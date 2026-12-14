import { sahkanUrlPlatformLti } from './konfig';

export type StatusPlatform = 'menunggu' | 'aktif' | 'nyahaktif';

export const medanUrlPlatform = ['auth_login_url', 'auth_token_url', 'jwks_url'] as const;

export type PlatformLti = Record<(typeof medanUrlPlatform)[number], string | null> & {
  id: string;
  issuer: string;
  client_id: string;
  deployment_ids: string[];
  status: StatusPlatform;
  dikemas_pada: string | null;
};

export function objek(nilai: unknown): Record<string, unknown> {
  if (typeof nilai !== 'object' || nilai === null || Array.isArray(nilai)) throw new Error('input');
  return nilai as Record<string, unknown>;
}

function teks(nilai: unknown, had: number) {
  if (typeof nilai !== 'string' || !nilai.trim() || nilai.length > had) throw new Error('input');
  return nilai.trim();
}

export function uuid(nilai: unknown) {
  if (typeof nilai !== 'string' || !/^[0-9a-f]{8}(?:-[0-9a-f]{4}){3}-[0-9a-f]{12}$/i.test(nilai)) {
    throw new Error('input');
  }
  return nilai.toLowerCase();
}

export function kelasPilihan(nilai: unknown): string | null {
  return nilai === null ? null : uuid(nilai);
}

export function inputPlatform(nilai: unknown, sedia?: PlatformLti): Omit<PlatformLti, 'id' | 'dikemas_pada'> {
  const data = objek(nilai);
  const status = data.status === undefined ? sedia?.status ?? 'menunggu' : data.status;
  if (status !== 'menunggu' && status !== 'aktif' && status !== 'nyahaktif') throw new Error('input');
  if (!sedia && status !== 'menunggu') throw new Error('input');
  if (sedia && status !== sedia.status && status !== 'nyahaktif'
    && !(sedia.status === 'menunggu' && status === 'aktif')) throw new Error('input');

  const issuer = sedia?.issuer ?? teks(data.issuer, 2048);
  if (!sedia) sahkanUrlPlatformLti(issuer);
  const client_id = sedia?.client_id ?? teks(data.client_id, 255);
  const senarai = data.deployment_ids === undefined ? sedia?.deployment_ids ?? [] : data.deployment_ids;
  if (!Array.isArray(senarai) || (data.deployment_ids !== undefined && senarai.length > 100)) throw new Error('input');
  const deployment_ids = data.deployment_ids === undefined
    ? senarai as string[]
    : Array.from(new Set(senarai.map((item: unknown) => teks(item, 255))));

  function url(medan: (typeof medanUrlPlatform)[number]) {
    const ubah = data[medan];
    const nilai = ubah === undefined ? sedia?.[medan] ?? null : ubah;
    if (nilai === null || nilai === '') {
      if (status === 'aktif') throw new Error('input');
      return null;
    }
    const alamat = teks(nilai, 2048);
    if (ubah !== undefined || status === 'aktif') return sahkanUrlPlatformLti(alamat).href;
    return alamat;
  }

  return { issuer, client_id, deployment_ids, status,
    auth_login_url: url('auth_login_url'), auth_token_url: url('auth_token_url'), jwks_url: url('jwks_url') };
}

export function inputTempoh(nilai: unknown) {
  const data = objek(nilai);
  const topic = teks(data.topic_code, 64).toUpperCase();
  if (!/^[A-Z0-9]+(?:-[A-Z0-9]+)+$/.test(topic)) throw new Error('input');
  const kelas = data.class_id === undefined ? null : kelasPilihan(data.class_id);
  const hari = data.tempoh_sah_hari;
  if (hari !== null && (typeof hari !== 'number' || !Number.isInteger(hari) || hari < 1 || hari > 2147483647)) {
    throw new Error('input');
  }
  const ikutUmum = data.ikut_umum === undefined ? false : data.ikut_umum;
  if (typeof ikutUmum !== 'boolean' || (ikutUmum && (kelas === null || hari !== null))) throw new Error('input');
  return { p_kelas: kelas, p_topic: topic, p_hari: hari, p_ikut_umum: ikutUmum };
}
