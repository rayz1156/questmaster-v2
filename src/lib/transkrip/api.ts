import { NextResponse } from 'next/server';
import { bearerFromReq, getServiceSupabase, requireUser } from '@/lib/supabase-route';
import { dalamHad } from '@/lib/hadKadar';
import { hasil } from './kumpul';

export const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
export const TOKEN = /^[0-9a-f]{32}$/;
export type Objek = Record<string, unknown>;
export class RalatTranskrip extends Error {
  constructor(message: string, public status = 400) { super(message); }
}

export function json(data: unknown, status = 200) {
  return NextResponse.json(data, { status, headers: { 'Cache-Control': 'private, no-store' } });
}

export async function laluan(fn: () => Promise<Response>) {
  try { return await fn(); }
  catch (e) {
    if (e instanceof RalatTranskrip) return json({ error: e.message }, e.status);
    console.error('KZ-TRK:', e instanceof Error ? e.message : 'Unexpected failure');
    return json({ error: 'Transcript request failed.' }, 500);
  }
}

export async function pengguna(req: Request) {
  if (!bearerFromReq(req)) throw new RalatTranskrip('Not authenticated.', 401);
  const auth = await requireUser(req);
  if (!auth.user) throw new RalatTranskrip('Not authenticated.', 401);
  const profil = await hasil(auth.supa.from('qm_profiles').select('suspended').eq('id', auth.user.id).maybeSingle<{ suspended: boolean }>());
  if (!profil || profil.suspended) throw new RalatTranskrip('Forbidden.', 403);
  return { user: auth.user, supa: auth.supa };
}

export async function akses(req: Request, classId?: string, adminOnly = false) {
  if (classId) idSah(classId);
  const auth = await pengguna(req);
  const admin = await hasil(auth.supa.rpc('qm_admin_aktif')) === true;
  if (adminOnly && !admin) throw new RalatTranskrip('Forbidden.', 403);
  if (classId && !admin &&
    await hasil(auth.supa.rpc('qm_certificate_is_educator', { p_class: classId })) !== true) {
    throw new RalatTranskrip('Forbidden.', 403);
  }
  return { ...auth, admin, svc: getServiceSupabase() };
}

export function had(user: string, tindakan: string, bilangan: number) {
  if (!dalamHad('transcript:' + tindakan + ':' + user, bilangan)) {
    throw new RalatTranskrip('Too many requests. Try again in a minute.', 429);
  }
}

export function objek(v: unknown): Objek {
  if (!v || typeof v !== 'object' || Array.isArray(v)) throw new RalatTranskrip('Expected a JSON object.');
  return v as Objek;
}
export async function badan(req: Request) {
  return objek(await req.json().catch(() => null));
}

export function idSah(v: unknown): string {
  if (typeof v !== 'string' || !UUID.test(v)) throw new RalatTranskrip('Invalid ID.');
  return v.toLowerCase();
}

export function senaraiId(v: unknown): string[] {
  if (!Array.isArray(v) || v.length < 1 || v.length > 5000) throw new RalatTranskrip('Invalid ID list.');
  return Array.from(new Set(v.map(idSah)));
}

export function teks(v: unknown, max: number): string {
  if (typeof v !== 'string' || !v.trim() || v.trim().length > max) throw new RalatTranskrip('Invalid text.');
  return v.trim();
}

export function nombor(v: unknown, min: number, max: number, bulat = true): number {
  if (typeof v !== 'number' || !Number.isFinite(v) || v < min || v > max || (bulat && !Number.isInteger(v))) {
    throw new RalatTranskrip('Invalid number.');
  }
  return v;
}

export function booleanSah(v: unknown): boolean {
  if (typeof v !== 'boolean') throw new RalatTranskrip('Expected a boolean.');
  return v;
}

