export const DOMAIN_EMEL_SINTETIK = 'lti.kuizen.invalid';

export function adalahEmelSintetik(emel: unknown): boolean {
  if (typeof emel !== 'string') return false;
  const alamat = emel.trim();
  const petiMel = /<([^<>]+)>$/.exec(alamat)?.[1] ?? alamat;
  const pemisah = petiMel.lastIndexOf('@');
  if (pemisah <= 0) return false;
  const domain = petiMel.slice(pemisah + 1).trim().toLowerCase().replace(/\.$/, '');
  return domain === DOMAIN_EMEL_SINTETIK || domain.endsWith(`.${DOMAIN_EMEL_SINTETIK}`);
}
