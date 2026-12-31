import { randomUUID } from 'node:crypto';
import { NextResponse } from 'next/server';
import { akses, badan, had, idSah, json, pengguna, RalatTranskrip, senaraiId } from './api';
import { MEDAN_REKOD, logoTranskrip, namaFail, pdfDaripadaRekod, terbitkan, urlSah } from './keluarkan';
import { bacaTetapan, hasil, pesertaKelas, semua } from './kumpul';
import { kumpul } from './kumpulPencapaian';
import { bahagianPencapaian } from './pencapaian';
import { SEBAB, sebabTidakLayak } from './layak';
import { adalahPencapaian, MOD_HANTAR, type Bahasa, type RekodTranskrip } from './jenis';
import { disahkan, jenisBaris, topengEmel } from './penghantaran';
import { kadarSesaat, mulaPekerja } from '@/lib/sijil/pekerjaEmel';
import { pelanEmelKelas } from '@/lib/sijil/kebenaranKelas';
import { getServiceSupabase } from '@/lib/supabase-route';

const SAIZ_KELOMPOK = 25;
const TARIKH = () => new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());

function bahasa(v: unknown): Bahasa | undefined {
  if (v === undefined) return undefined;
  if (v === 'ms' || v === 'en') return v;
  throw new RalatTranskrip('Invalid language.');
}

type Ringkas = Omit<RekodTranskrip, 'data' | 'pdf_path' | 'manage_token'>;

function ringkas(r: Ringkas) {
  return {
    id: r.id, participant_id: r.participant_id, certificate_id: r.certificate_id, lang: r.lang,
    generated_at: r.generated_at, public_url: r.public_revoked_at ? null : urlSah(r.public_token),
    download_path: '/api/transcripts/' + r.id + '/download',
  };
}

export async function senaraiTranskrip(req: Request, classId: string) {
  const { svc } = await akses(req, classId);
  const peserta = new URL(req.url).searchParams.get('participant_id');
  if (peserta) {
    const row = await hasil(svc.from('qm_transcripts').select(MEDAN_REKOD).eq('class_id', classId)
      .eq('participant_id', idSah(peserta)).maybeSingle<RekodTranskrip>());
    if (!row) throw new RalatTranskrip('Transcript not found.', 404);
    return json({ transcript: { ...ringkas(row), data: row.data } });
  }
  const medan = 'id,class_id,participant_id,certificate_id,lang,public_token,public_revoked_at,generated_at';
  const rows = await semua<Ringkas>((a, b) => svc.from('qm_transcripts').select(medan)
    .eq('class_id', classId).order('participant_id').range(a, b));
  return json({ transcripts: rows.map(ringkas) });
}

export async function janaTranskrip(req: Request, classId: string) {
  const mula = Date.now();
  const { svc, user } = await akses(req, classId);
  had(user.id, 'generate', 12);
  const input = await badan(req);
  const lang = bahasa(input.lang);
  const ahli = await pesertaKelas(svc, classId);
  const ada = new Set(ahli);
  const diminta = input.participant_ids === undefined ? ahli : senaraiId(input.participant_ids);
  const sah = diminta.filter(id => ada.has(id));
  const skipped = diminta.filter(id => !ada.has(id)).map(participant_id => ({ participant_id, reason: 'Not a class participant.' }));
  const kelompok = sah.slice(0, SAIZ_KELOMPOK);
  const generated: ReturnType<typeof ringkas>[] = [];
  const failed: { participant_id: string; reason: string }[] = [];
  const dikumpul = kelompok.length ? await kumpul(svc, classId, kelompok, TARIKH(), lang) : [];
  // Transkrip pencapaian hanya untuk peserta yang sudah tamat T3.
  const bahan = dikumpul.filter(r => !adalahPencapaian(r.data) || r.data.followup);
  for (const r of dikumpul) if (!bahan.includes(r)) skipped.push({ participant_id: r.participantId, reason: 'Follow-up test (T3) not completed.' });
  const logo = await logoTranskrip(svc, bahan[0]?.logoPath ?? null);
  let i = 0;
  while (i < bahan.length && (i === 0 || Date.now() - mula < 38_000)) {
    const hasilKelompok = await Promise.allSettled(bahan.slice(i, i + 4).map(r =>
      terbitkan(svc, classId, user.id, r.participantId, r.data, r.certificateId, logo)));
    for (const [j, r] of Array.from(hasilKelompok.entries())) {
      if (r.status === 'fulfilled') generated.push(ringkas(r.value));
      else {
        console.error('KZ-TRK generation:', r.reason instanceof Error ? r.reason.message : 'Unknown error');
        failed.push({ participant_id: bahan[i + j].participantId, reason: 'Generation could not be completed. Retry this participant.' });
      }
    }
    i += hasilKelompok.length;
  }
  return json({ generated, skipped, failed, remaining_ids: [...bahan.slice(i).map(r => r.participantId), ...sah.slice(kelompok.length)] });
}

export async function pratontonTranskrip(req: Request, classId: string) {
  const { svc, user } = await akses(req, classId);
  had(user.id, 'preview', 20);
  const input = await badan(req);
  const id = idSah(input.participant_id);
  const ahli = await hasil(svc.from('qm_class_members').select('user_id').eq('class_id', classId)
    .eq('user_id', id).maybeSingle());
  if (!ahli) throw new RalatTranskrip('Participant not found.', 404);
  const [rekod] = await kumpul(svc, classId, [id], TARIKH(), bahasa(input.lang));
  // Pratonton data menggunakan pengiraan yang sama dan tidak menerbitkan pautan.
  const { bahagianDipapar } = await import('./kira');
  const sections = adalahPencapaian(rekod.data) ? bahagianPencapaian(rekod.data) : bahagianDipapar(rekod.data);
  return json({ participant_id: id, data: rekod.data, sections });
}

export async function bacaPenghantaran(req: Request, classId: string) {
  const { svc } = await akses(req, classId);
  const url = new URL(req.url);
  const participant = url.searchParams.get('participant_id');
  const q = svc.from('qm_transcript_delivery_log').select('created_at,sent_at,participant_id,delivery_mode,status')
    .eq('class_id', classId);
  if (participant) q.eq('participant_id', idSah(participant));
  return json({ deliveries: await hasil(q.order('created_at', { ascending: false }).limit(200)) ?? [] });
}

export async function hantarTranskrip(req: Request, classId: string) {
  const { svc, supa, user } = await akses(req, classId);
  had(user.id, 'send', 20);
  const input = await badan(req);
  const sahkan = disahkan(input.confirm);
  const { tetapan } = await bacaTetapan(svc, classId);
  const selepasT3 = tetapan.transcript_after_followup;
  const mod = input.mode === undefined ? (selepasT3 ? 'separate' : tetapan.delivery_mode) : MOD_HANTAR.find(v => v === input.mode);
  if (!mod) throw new RalatTranskrip('Invalid delivery mode.');
  if (sahkan && !(await pelanEmelKelas(supa, classId))) {
    throw new RalatTranskrip('Sending transcript or certificate emails requires a Pro or Institution plan. Preview is still available.', 403);
  }
  const ahli = await pesertaKelas(svc, classId);
  const ada = new Set(ahli);
  const diminta = input.participant_ids === 'all' ? ahli : senaraiId(input.participant_ids);
  const sah = diminta.filter(id => ada.has(id));
  const ids = sah.slice(0, SAIZ_KELOMPOK);
  const skipped = diminta.filter(id => !ada.has(id)).map(participant_id => ({ participant_id, reason: 'Not a class participant.' }));
  const { kind, include_transcript } = jenisBaris(mod);
  type Sijil = { id: string; participant_id: string; pdf_path: string };
  type Transkrip = { id: string; participant_id: string; version: number | null };
  const [sijil, transkrip, profil] = ids.length ? await Promise.all([
    kind === 'certificate' ? hasil(svc.from('qm_certificates').select('id,participant_id,pdf_path')
      .eq('class_id', classId).is('revoked_at', null).not('pdf_path', 'is', null)
      .in('participant_id', ids).order('issued_at', { ascending: false }).returns<Sijil[]>()) : [],
    mod !== 'certificate_only' ? hasil(svc.from('qm_transcripts').select('id,participant_id,version:data->version').eq('class_id', classId)
      .in('participant_id', ids).returns<Transkrip[]>()) : [],
    hasil(svc.from('qm_profiles').select('id,display_name').in('id', ids)
      .returns<{ id: string; display_name: string | null }[]>()),
  ]) : [[], [], []];
  const namaPeserta = new Map((profil ?? []).map(p => [p.id, p.display_name]));

  const [queuedSijil, queuedTranscript] = await Promise.all([
    sijil?.length ? hasil(svc.from('qm_certificate_email_queue').select('certificate_id').in('certificate_id', sijil.map(s => s.id))
      .in('status', ['queued', 'sending', 'retrying'])) : [],
    transkrip?.length ? hasil(svc.from('qm_certificate_email_queue').select('transcript_id').in('transcript_id', transkrip.map(t => t.id))
      .in('status', ['queued', 'sending', 'retrying'])) : [],
  ]);
  // Kelas mod T3 dengan 'all': jangan hantar semula kepada yang sudah menerima transkrip.
  const sudahTerima = new Set(selepasT3 && input.participant_ids === 'all' && transkrip?.length
    ? (await hasil(svc.from('qm_certificate_email_queue').select('transcript_id').in('transcript_id', transkrip.map(t => t.id))
      .eq('status', 'sent')) ?? []).map(r => r.transcript_id) : []);
  const certAktif = new Set((queuedSijil ?? []).map(r => r.certificate_id));
  const trkAktif = new Set((queuedTranscript ?? []).map(r => r.transcript_id));
  const sasaran: { participant_id: string; name: string | null; masked_email: string; certificate_id: string | null; transcript_id: string | null }[] = [];
  for (let i = 0; i < ids.length; i += 5) {
    const hasilKumpulan = await Promise.all(ids.slice(i, i + 5).map(async participant_id => {
      const cert = sijil?.find(s => s.participant_id === participant_id);
      const trk = transkrip?.find(t => t.participant_id === participant_id);
      const tolak = (reason: string) => ({ skip: { participant_id, reason } });
      if (kind === 'certificate' && !cert) return tolak('Certificate PDF not available.');
      if (mod !== 'certificate_only' && !trk) return tolak('Transcript has not been generated.');
      if (selepasT3 && mod !== 'certificate_only') {
        if (trk?.version !== 2) return tolak('Achievement transcript (T3) has not been generated.');
        const sebab = await sebabTidakLayak(svc, classId, participant_id);
        if (sebab) return tolak(SEBAB[sebab]);
        if (sudahTerima.has(trk.id)) return tolak('Already sent.');
      }
      if ((cert && certAktif.has(cert.id)) || (trk && trkAktif.has(trk.id))) return tolak('Already queued.');
      const { data, error } = await svc.auth.admin.getUserById(participant_id);
      if (error && error.status !== 404) throw new Error(error.message);
      const masked_email = topengEmel(data?.user?.email ?? '');
      if (!masked_email) return tolak('No valid email address.');
      const displayName = namaPeserta.get(participant_id)?.trim();
      const name = displayName && !displayName.includes('@') ? displayName : null;
      return { recipient: { participant_id, name, masked_email, certificate_id: cert?.id ?? null, transcript_id: trk?.id ?? null } };
    }));
    for (const r of hasilKumpulan) {
      if ('skip' in r) skipped.push(r.skip);
      else sasaran.push(r.recipient);
    }
  }
  const recipients = sasaran.map(({ name, masked_email }) => ({ name, masked_email }));
  const masa = Math.ceil(sasaran.length / kadarSesaat());
  const respons = { dry_run: !sahkan, mode: mod, recipients, skipped, estimated_seconds: masa, remaining_ids: sah.slice(ids.length) };
  if (!sahkan || !sasaran.length) return json({ ...respons, queued: 0 });
  if (!(process.env.SMTP_HOST || process.env.BREVO_SMTP_HOST) ||
      !(process.env.SMTP_USER || process.env.BREVO_SMTP_USER)) {
    throw new RalatTranskrip('SMTP not configured', 500);
  }
  const requested = randomUUID();
  let queued = 0;
  for (const r of sasaran) {
    const { error } = await svc.from('qm_certificate_email_queue').insert({
      kind, include_transcript, class_id: classId, participant_id: r.participant_id, certificate_id: r.certificate_id,
      transcript_id: r.transcript_id, delivery_mode: mod, requested_by: user.id,
      idempotency_key: 'transcript:' + r.participant_id + ':' + requested,
    });
    if (!error) queued += 1;
    else {
      if (error.code !== '23505') console.error('KZ-TRK queue:', error.message);
      skipped.push({ participant_id: r.participant_id, reason: error.code === '23505' ? 'Already queued.' : 'Could not queue.' });
    }
  }
  if (queued) mulaPekerja();
  return json({ ...respons, queued });
}

export async function muatTurun(req: Request, id: string) {
  const { user, supa } = await pengguna(req);
  had(user.id, 'download', 30);
  const r = await hasil(supa.from('qm_transcripts').select('data,class_id,public_token').eq('id', idSah(id))
    .maybeSingle<Pick<RekodTranskrip, 'data' | 'class_id' | 'public_token'>>());
  if (!r) throw new RalatTranskrip('Transcript not found.', 404);
  const bytes = await pdfDaripadaRekod(getServiceSupabase(), r);
  return new NextResponse(Buffer.from(bytes), { headers: {
    'Content-Type': 'application/pdf', 'Content-Disposition': `attachment; filename="${namaFail(r.data)}"`,
    'Cache-Control': 'private, no-store', 'X-Content-Type-Options': 'nosniff',
  } });
}

export async function pautanAwam(req: Request, id: string) {
  const { user, supa } = await pengguna(req);
  had(user.id, 'public-link', 20);
  const input = await badan(req);
  if (input.action !== 'revoke' && input.action !== 'reissue') throw new RalatTranskrip('Invalid action.');
  id = idSah(id);
  const row = await hasil(supa.from('qm_transcripts').select('id').eq('id', id).maybeSingle());
  if (!row) throw new RalatTranskrip('Transcript not found.', 404);
  if (!disahkan(input.confirm)) return json({ dry_run: true, id, action: input.action });
  const rpc = input.action === 'revoke' ? 'qm_transcript_revoke_link' : 'qm_transcript_reissue_link';
  const v = await hasil(supa.rpc(rpc, { p_id: id }));
  if (!v) throw new RalatTranskrip('Transcript not found.', 404);
  return json(input.action === 'revoke' ? { revoked: true } : { public_url: urlSah(String(v)) });
}
