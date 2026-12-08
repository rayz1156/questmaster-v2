import type { SupabaseClient } from '@supabase/supabase-js';
import { emelTranskrip, tambahEmelTranskrip } from '@/lib/i18n/emel';
import { MAKS_LAMPIRAN } from '@/lib/sijil/emelSijil';
import { MEDAN_REKOD, logoTranskrip, pautanPdf, pdfDaripadaRekod, terbitkan, urlSah, urlUrus } from './keluarkan';
import { hasil, kumpul } from './kumpul';
import type { RekodTranskrip } from './jenis';

type Lampiran = { filename: string; content: Buffer; contentType: string };
type Kandungan = ReturnType<typeof emelTranskrip>;
type LampiranTranskrip = { teks: ReturnType<typeof emelTranskrip>; pdf: Lampiran | null; gantiSijil: boolean };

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
    r = await terbitkan(svc, baris.class_id, baris.requested_by, participantId, bahan.data,
      baris.certificate_id, await logoTranskrip(svc, bahan.logoPath));
  }
  if (!r) return null;
  const bytes = await pdfDaripadaRekod(svc, r);
  const hantarPautan = sijilBytes + bytes.length > MAKS_LAMPIRAN;
  const pdfUrl = hantarPautan ? await pautanPdf(svc, r, bytes) : null;
  return {
    teks: emelTranskrip(r.lang, {
      program: r.data.courseName, pdfUrl, publicUrl: r.public_revoked_at ? null : urlSah(r.public_token),
      manageUrl: urlUrus(r.manage_token), certificateUrl: hantarPautan ? sijilUrl : undefined,
    }),
    pdf: pdfUrl ? null : { filename: 'transkrip-kemahiran.pdf', content: Buffer.from(bytes), contentType: 'application/pdf' },
    gantiSijil: hantarPautan,
  };
}
