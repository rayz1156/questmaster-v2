import type { SupabaseClient } from '@supabase/supabase-js';
import { emelPencapaian, emelTranskrip, tambahEmelTranskrip } from '@/lib/i18n/emel';
import { namaKursusPaparan } from '@/lib/kajian-solo-emel';
import { MAKS_LAMPIRAN } from '@/lib/sijil/emelSijil';
import { MEDAN_REKOD, logoTranskrip, namaFail, pautanPdf, pdfDaripadaRekod, terbitkan, urlSah, urlUrus } from './keluarkan';
import { hasil } from './kumpul';
import { kumpul } from './kumpulPencapaian';
import { sebabTidakLayak } from './layak';
import { adalahPencapaian, type RekodTranskrip } from './jenis';

type Lampiran = { filename: string; content: Buffer; contentType: string };
type Kandungan = ReturnType<typeof emelTranskrip>;
type LampiranTranskrip = { teks: ReturnType<typeof emelTranskrip>; pdf: Lampiran | null; gantiSijil: boolean; balasKe?: string };

/** Reply-To pemilik kelas (tetapan sijil). Penghantar ialah noreply, jadi tanpa ini balasan hilang. */
async function balasKePemilik(svc: SupabaseClient, classId: string) {
  const kelas = await hasil(svc.from('qm_classes').select('owner_id').eq('id', classId).maybeSingle<{ owner_id: string }>());
  if (!kelas) return undefined;
  const lalai = await hasil(svc.from('qm_certificate_defaults').select('email_template').eq('educator_id', kelas.owner_id)
    .maybeSingle<{ email_template: { reply_to?: string } | null }>());
  const alamat = lalai?.email_template?.reply_to?.trim();
  return alamat && /^[^\s@<>"']+@[^\s@<>"']+\.[^\s@<>"']+$/.test(alamat) ? alamat : undefined;
}

export function bentukEmelSijil(kandungan: Kandungan, sijil: Lampiran | null, trk?: LampiranTranskrip) {
  if (!trk) return { ...kandungan, attachments: sijil ? [sijil] : undefined };
  const attachments = [trk.gantiSijil ? null : sijil, trk.pdf].filter((l): l is Lampiran => Boolean(l));
  return { ...tambahEmelTranskrip(kandungan, trk.teks), attachments: attachments.length ? attachments : undefined };
}

export async function sediaTranskripEmel(
  svc: SupabaseClient, baris: {
    class_id: string; transcript_id: string | null; requested_by: string | null;
    kind: string; certificate_id: string | null;
  }, participantId: string, sijilBytes: number, sijilUrl?: string,
): Promise<LampiranTranskrip | null> {
  const ahli = await hasil(svc.from('qm_class_members').select('user_id')
    .eq('class_id', baris.class_id).eq('user_id', participantId).maybeSingle());
  if (!ahli) return null;
  const query = svc.from('qm_transcripts').select(MEDAN_REKOD).eq('class_id', baris.class_id).eq('participant_id', participantId);
  let r = await hasil((baris.transcript_id ? query.eq('id', baris.transcript_id) : query).maybeSingle<RekodTranskrip>());
  if (!r && !baris.transcript_id && baris.kind === 'certificate' && baris.requested_by) {
    const tarikh = new Intl.DateTimeFormat('sv-SE', { timeZone: 'Asia/Kuala_Lumpur' }).format(new Date());
    const [bahan] = await kumpul(svc, baris.class_id, [participantId], tarikh);
    // Transkrip pencapaian hanya wujud selepas T3; sijil tetap dihantar.
    if (adalahPencapaian(bahan.data) && !bahan.data.followup) return null;
    r = await terbitkan(svc, baris.class_id, baris.requested_by, participantId, bahan.data,
      baris.certificate_id, await logoTranskrip(svc, bahan.logoPath));
  }
  if (!r) return null;
  // Semak semula sejurus sebelum menghantar: peserta mungkin baru berhenti melanggan.
  if (adalahPencapaian(r.data) && await sebabTidakLayak(svc, baris.class_id, participantId)) return null;
  const bytes = await pdfDaripadaRekod(svc, r);
  const hantarPautan = sijilBytes + bytes.length > MAKS_LAMPIRAN;
  const pdfUrl = hantarPautan ? await pautanPdf(svc, r, bytes) : null;
  const publicUrl = r.public_revoked_at ? null : urlSah(r.public_token);
  const pdf = pdfUrl ? null : { filename: namaFail(r.data), content: Buffer.from(bytes), contentType: 'application/pdf' };
  if (adalahPencapaian(r.data)) {
    const balasKe = await balasKePemilik(svc, baris.class_id);
    return {
      teks: emelPencapaian({
        nama: r.data.participantName, kursus: namaKursusPaparan(r.data.courseName), pdfUrl, adaQr: Boolean(publicUrl),
        urusUrl: urlUrus(r.manage_token), bolehBalas: Boolean(balasKe),
        certificateUrl: hantarPautan && baris.kind === 'certificate' ? sijilUrl : undefined,
      }),
      pdf, gantiSijil: hantarPautan, balasKe,
    };
  }
  return {
    teks: emelTranskrip(r.lang, {
      program: r.data.courseName, pdfUrl, publicUrl,
      manageUrl: urlUrus(r.manage_token), certificateUrl: hantarPautan ? sijilUrl : undefined,
    }),
    pdf,
    gantiSijil: hantarPautan,
  };
}
