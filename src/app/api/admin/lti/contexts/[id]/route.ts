import { NextResponse } from 'next/server';
import { aksesLti, ralatDbLti, ralatLti } from '@/lib/lti/admin-route';
import { kelasPilihan, objek, uuid } from '@/lib/lti/admin-input';

export async function PATCH(req: Request, { params }: { params: { id: string } }) {
  const auth = await aksesLti(req);
  if (auth.response) return auth.response;
  let args;
  try {
    const { class_id, previous_class_id } = objek(await req.json());
    args = {
      p_id: uuid(params.id), p_asal: kelasPilihan(previous_class_id ?? null),
      p_kelas: kelasPilihan(class_id), p_semak_asal: previous_class_id !== undefined,
    };
  } catch {
    return ralatLti('input', 400);
  }

  const { error } = await auth.supa.rpc('qm_lti_admin_link', args);
  return error ? ralatDbLti(error) : NextResponse.json({ ok: true });
}
