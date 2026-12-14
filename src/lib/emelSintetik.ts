import { createHash } from 'node:crypto';
import addressparser from 'nodemailer/lib/addressparser';
import { adalahEmelSintetik, DOMAIN_EMEL_SINTETIK } from './domainEmelLti';

export { adalahEmelSintetik, DOMAIN_EMEL_SINTETIK } from './domainEmelLti';

/** generasi > 0 hanya apabila alamat terdahulu masih dipegang akaun yang sudah dinyahpaut. */
export function binaEmelSintetik(platformId: string, sub: string, generasi = 0): string {
  const asas = generasi ? [platformId, sub, generasi] : [platformId, sub];
  const hash = createHash('sha256').update(JSON.stringify(asas)).digest('hex').slice(0, 32);
  return `lti-${hash}@${DOMAIN_EMEL_SINTETIK}`;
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
