/**
 * GET /api/certificates/[id]/download
 *
 * Peserta pemilik sijil, pendidik kelas, atau pemilik kuiz dan admin untuk sijil kuiz. Balas redirect ke URL
 * bertandatangan Supabase Storage yang sah 5 minit.
 *
 * M3: bacaan sijil kelas guna klien Bearer (RLS menapis), dan setiap kegagalan
 * akses dibalas 404 generik supaya kewujudan ID sijil tidak bocor melalui
 * beza kod status 403 vs 404.
 */
import { NextRequest, NextResponse } from 'next/server';
import { requireUser, getServiceSupabase } from '@/lib/supabase-route';
import { bacaSijilKuiz } from '@/lib/sijil/aksesKuiz';
import { ralatJson } from '@/lib/i18n/ralatApi';

export const dynamic = 'force-dynamic';
export const fetchCache = 'force-no-store';

export async function GET(req: NextRequest, { params }: { params: { id: string } }) {
  const auth = await requireUser(req);
  if (auth.response) return auth.response;
  const certId = params.id;

  // Baca dengan klien Bearer: RLS hanya menunjukkan baris kepada pemilik
  // sijil atau pendidik kelas. Baris tidak kelihatan = 404 generik.
  const { data: sijilKelas } = await auth.supa
    .from('qm_certificates')
    .select('id, participant_id, class_id, pdf_path')
    .eq('id', certId)
    .maybeSingle();
  const cert = sijilKelas ?? (await bacaSijilKuiz(auth.supa, auth.user!.id, [certId]))[0];
  if (!cert) {
    return ralatJson('Certificate not found.', 404);
  }

  if (!cert.pdf_path) {
    return ralatJson('Certificate PDF is not ready.', 409);
  }

  // Tandatangani URL storage dengan service role (bucket peribadi,
  // tiada akses langsung).
  const svc = getServiceSupabase();
  const { data, error } = await svc.storage
    .from('certificates')
    .createSignedUrl(cert.pdf_path, 300);
  if (error || !data) {
    return ralatJson('Could not sign the download URL.', 500);
  }
  return NextResponse.redirect(data.signedUrl, 302);
}
