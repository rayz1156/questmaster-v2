import { createHash } from 'node:crypto';
import addressparser from 'nodemailer/lib/addressparser';

export const DOMAIN_EMEL_SINTETIK = 'lti.kuizen.invalid';

export function binaEmelSintetik(platformId: string, sub: string): string {
  const hash = createHash('sha256').update(JSON.stringify([platformId, sub])).digest('hex').slice(0, 32);
  return `lti-${hash}@${DOMAIN_EMEL_SINTETIK}`;
}

export function adalahEmelSintetik(emel: unknown): boolean {
  return typeof emel === 'string' && emel.trim().toLowerCase().endsWith(`@${DOMAIN_EMEL_SINTETIK}`);
}

export function adaEmelBolehHantar(emel: string | null | undefined): emel is string {
  return !!emel && !adalahEmelSintetik(emel);
}

/** Tapis setiap peti mel SMTP, termasuk alamat dengan nama paparan atau dalam kumpulan. */
export function tapisPenerimaSmtp(penerima: string) {
  const alamat = addressparser(penerima, { flatten: true });
  const dibenarkan = alamat.filter(({ address }) => adaEmelBolehHantar(address));
  if (dibenarkan.length === 0) return null;
  return dibenarkan.length === alamat.length ? penerima : dibenarkan;
}
