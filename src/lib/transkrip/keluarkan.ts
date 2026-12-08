import { randomUUID } from 'node:crypto';
import { readFile } from 'node:fs/promises';
import { join } from 'node:path';
import type { SupabaseClient } from '@supabase/supabase-js';
import type { DataTranskrip, RekodTranskrip } from './jenis';
import { janaPdf } from './janaPdf';
import { hasil } from './kumpul';

export const MEDAN_REKOD = 'id,class_id,participant_id,certificate_id,data,lang,pdf_path,public_token,public_revoked_at,manage_token,generated_at';
const ASAS = (process.env.NEXT_PUBLIC_SITE_URL || process.env.MCP_PUBLIC_URL || 'https://kuizen.fun').replace(/\/$/, '');

export function urlSah(token: string) {
  return ASAS + '/transkrip/' + token;
}

export function urlUrus(token: string) {
  return ASAS + '/transkrip/urus/' + token;
}

export async function logoTranskrip(svc: SupabaseClient, logoPath: string | null) {
  const veltrix = await readFile(join(process.cwd(), 'public', 'brand', 'veltrix-logo.png')).catch(() => undefined);
  if (!logoPath) return { veltrix };
  const { data } = await svc.storage.from('certificate-assets').download(logoPath);
  return { veltrix, organizer: data ? new Uint8Array(await data.arrayBuffer()) : undefined };
}

async function simpanPdf(svc: SupabaseClient, path: string, bytes: Uint8Array) {
  const { error } = await svc.storage.from('certificates').upload(path, bytes, {
    contentType: 'application/pdf', upsert: true, cacheControl: '0',
  });
  if (error) throw new Error(error.message);
}

export async function terbitkan(
  svc: SupabaseClient, classId: string, actorId: string, participantId: string,
  data: DataTranskrip, certificateId: string | null, logo: Awaited<ReturnType<typeof logoTranskrip>>,
) {
  const lama = await hasil(svc.from('qm_transcripts').select(MEDAN_REKOD).eq('class_id', classId)
    .eq('participant_id', participantId).maybeSingle<RekodTranskrip>());
  const id = lama?.id ?? randomUUID();
  const token = lama?.public_token ?? randomUUID().replace(/-/g, '');
  const path = classId + '/transkrip/' + id + '.pdf';
  const bytes = await janaPdf(data, urlSah(token), logo);
  const now = new Date().toISOString();
  const butiran = { data, lang: data.lang, certificate_id: certificateId, generated_at: now, generated_by: actorId, updated_at: now };
  const jadual = svc.from('qm_transcripts');
  const rekod = await hasil((lama
    ? jadual.update(butiran).eq('id', id).eq('generated_at', lama.generated_at).eq('public_token', token)
    : jadual.insert({ ...butiran, id, class_id: classId, participant_id: participantId, pdf_path: path, public_token: token }))
    .select(MEDAN_REKOD).single<RekodTranskrip>());
  if (!rekod) throw new Error('Transcript could not be saved');
  await simpanPdf(svc, path, bytes);
  return rekod;
}

export async function pdfDaripadaRekod(
  svc: SupabaseClient, rekod: Pick<RekodTranskrip, 'data' | 'class_id' | 'public_token'>,
) {
  const templat = await hasil(svc.from('qm_certificate_templates').select('logo_path').eq('class_id', rekod.class_id)
    .eq('is_active', true).maybeSingle<{ logo_path: string | null }>());
  const logo = await logoTranskrip(svc, templat?.logo_path ?? null);
  return janaPdf(rekod.data, urlSah(rekod.public_token), logo);
}

export async function pautanPdf(svc: SupabaseClient, rekod: RekodTranskrip, bytes: Uint8Array) {
  await simpanPdf(svc, rekod.pdf_path, bytes);
  const { data, error } = await svc.storage.from('certificates').createSignedUrl(rekod.pdf_path, 7 * 86400, {
    download: 'transkrip-kemahiran.pdf',
  });
  if (error || !data) throw new Error('Transcript download link unavailable');
  return data.signedUrl;
}
