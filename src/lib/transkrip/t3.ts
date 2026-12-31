/**
 * KZ-TRK-T3: jana dan gilirkan transkrip sebaik sahaja peserta tamat T3.
 *
 * Pencetus pangkalan data (migrasi 0109) memasukkan satu baris kerja bagi
 * setiap peserta setiap kelas apabila larian T3 tamat DAN tetapan kelas
 * hidup. Pekerja ini memproses baris itu setiap minit, jadi kegagalan di sini
 * tidak pernah menjejaskan rekod T3. E-mel dihantar oleh pekerja KZ-C.
 *
 * Satu e-mel sahaja: kunci utama kerja (class_id, user_id) dan
 * idempotency_key baris gilir yang tetap.
 */
import type { SupabaseClient } from '@supabase/supabase-js';
import { pelanEmelKelas } from '@/lib/sijil/kebenaranKelas';
import { mulaPekerja } from '@/lib/sijil/pekerjaEmel';
import { getServiceSupabase } from '@/lib/supabase-route';
import { adalahPencapaian } from './jenis';
import { logoTranskrip, terbitkan } from './keluarkan';
import { kumpul } from './kumpulPencapaian';
import { bacaTetapan, hasil } from './kumpul';
import { tarikhKL } from './pencapaian';
import { sebabTidakLayak } from './layak';

const MAKS_CUBAAN = 10;
const SELANG_MS = 60_000;
type Kerja = { class_id: string; user_id: string; attempts: number };

async function proses(svc: SupabaseClient, k: Kerja): Promise<{ status: 'queued' | 'skipped'; reason: string | null }> {
  const { tetapan } = await bacaTetapan(svc, k.class_id);
  if (!tetapan.transcript_after_followup) return { status: 'skipped', reason: 'setting_off' };
  if (!(await pelanEmelKelas(svc, k.class_id))) return { status: 'skipped', reason: 'plan' };
  const sebab = await sebabTidakLayak(svc, k.class_id, k.user_id);
  if (sebab) return { status: 'skipped', reason: sebab };
  const kunci = `transcript-t3:${k.class_id}:${k.user_id}`;
  const ada = await hasil(svc.from('qm_certificate_email_queue').select('id').eq('idempotency_key', kunci).maybeSingle());
  if (ada) return { status: 'queued', reason: null };

  const kelas = await hasil(svc.from('qm_classes').select('owner_id').eq('id', k.class_id).single<{ owner_id: string }>());
  const [bahan] = await kumpul(svc, k.class_id, [k.user_id], tarikhKL(new Date().toISOString()));
  if (!kelas || !bahan || !adalahPencapaian(bahan.data) || !bahan.data.followup) throw new Error('T3 result not readable');
  const rekod = await terbitkan(svc, k.class_id, kelas.owner_id, k.user_id, bahan.data, bahan.certificateId, await logoTranskrip(svc, null));
  const { error } = await svc.from('qm_certificate_email_queue').insert({
    kind: 'transcript', include_transcript: false, class_id: k.class_id, participant_id: k.user_id,
    certificate_id: null, transcript_id: rekod.id, delivery_mode: 'separate', requested_by: kelas.owner_id,
    idempotency_key: kunci,
  });
  // 23505: baris yang sama sudah ada, atau transkrip ini sedang dihantar secara manual.
  if (error && error.code !== '23505') throw new Error(error.message);
  return { status: 'queued', reason: null };
}

/** Satu pusingan. Memulangkan bilangan transkrip yang baru digilirkan. */
export async function jalankanTranskripT3(svc: SupabaseClient = getServiceSupabase()): Promise<number> {
  const kini = new Date();
  const kerja = await hasil(svc.from('qm_transcript_t3_jobs').select('class_id,user_id,attempts')
    .eq('status', 'pending').lte('next_attempt_at', kini.toISOString())
    .order('next_attempt_at').limit(10).returns<Kerja[]>()) ?? [];
  let bilangan = 0;
  for (const k of kerja) {
    const cubaan = k.attempts + 1;
    // Tuntut dengan syarat: hanya satu proses menang, dan proses yang mati
    // meninggalkan baris pending untuk cubaan seterusnya.
    const milik = await hasil(svc.from('qm_transcript_t3_jobs').update({
      attempts: cubaan, updated_at: kini.toISOString(),
      next_attempt_at: new Date(Date.now() + Math.min(6 * 3_600_000, SELANG_MS * 2 ** cubaan)).toISOString(),
    }).eq('class_id', k.class_id).eq('user_id', k.user_id).eq('status', 'pending').eq('attempts', k.attempts)
      .select('user_id').maybeSingle());
    if (!milik) continue;
    let kemas: { status?: string; reason: string | null };
    try {
      kemas = await proses(svc, k);
      if (kemas.status === 'queued') bilangan += 1;
    } catch (e) {
      const mesej = (e instanceof Error ? e.message : 'Unknown error').slice(0, 300);
      console.error('[transkrip-t3] cubaan ' + cubaan + ' gagal:', mesej);
      kemas = { ...(cubaan >= MAKS_CUBAAN ? { status: 'failed' } : {}), reason: mesej };
    }
    await hasil(svc.from('qm_transcript_t3_jobs').update({ ...kemas, updated_at: new Date().toISOString() })
      .eq('class_id', k.class_id).eq('user_id', k.user_id));
  }
  if (bilangan) mulaPekerja();
  return bilangan;
}

const g = globalThis as unknown as { __kzTranskripT3?: { berjalan: boolean } };

/** Mulakan pekerja berkala sekali bagi setiap proses. */
export function mulaTranskripT3(): void {
  if (g.__kzTranskripT3) return;
  const k = { berjalan: false };
  g.__kzTranskripT3 = k;
  const pusingan = () => {
    if (k.berjalan) return;
    k.berjalan = true;
    jalankanTranskripT3()
      .catch(e => console.error('[transkrip-t3] pusingan gagal:', e instanceof Error ? e.message : e))
      .finally(() => { k.berjalan = false; });
  };
  setInterval(pusingan, SELANG_MS);
  pusingan();
}
