import { randomBytes } from 'node:crypto';
import { sahkanUrlPlatformLti } from './konfig';
import { tandatangan } from './kunci';

const lti = 'https://purl.imsglobal.org/spec/lti/claim/';
const dl = 'https://purl.imsglobal.org/spec/lti-dl/claim/';

// URL pulang mesti URL platform yang sah dan seasal dengan issuer.
export function urlPulangSah(nilai: string, issuer: string): URL {
  const url = sahkanUrlPlatformLti(nilai);
  if (url.origin !== sahkanUrlPlatformLti(issuer).origin) {
    throw new Error('LTI return URL does not match the platform.');
  }
  return url;
}

export function bacaTetapanDeepLink(tetapan: Record<string, unknown> | undefined, issuer: string) {
  const returnUrl = tetapan?.deep_link_return_url;
  const jenis = tetapan?.accept_types;
  const data = tetapan?.data;
  if (typeof returnUrl !== 'string' || !Array.isArray(jenis) || !jenis.includes('ltiResourceLink')
    || (data !== undefined && typeof data !== 'string')) return null;
  try {
    urlPulangSah(returnUrl, issuer);
  } catch {
    return null;
  }
  return { returnUrl, data: data ?? null };
}

type ResponsDeepLink = {
  clientId: string;
  issuer: string;
  deploymentId: string;
  data: string | null;
  launchUrl: string;
  item: { id: string; tajuk: string; kod: string };
};

export function binaResponsDeepLink({ clientId, issuer, deploymentId, data, launchUrl, item }: ResponsDeepLink) {
  const iat = Math.floor(Date.now() / 1000);
  return tandatangan({
    nonce: randomBytes(32).toString('base64url'),
    [lti + 'deployment_id']: deploymentId,
    [lti + 'message_type']: 'LtiDeepLinkingResponse',
    [lti + 'version']: '1.3.0',
    // data dipulangkan tepat seperti diterima; tidak dihantar jika platform tidak memberinya.
    ...(data === null ? {} : { [dl + 'data']: data }),
    [dl + 'content_items']: [{
      type: 'ltiResourceLink',
      title: item.tajuk,
      url: launchUrl,
      custom: { topic_code: item.kod, kuizen_activity_id: item.id },
      lineItem: { scoreMaximum: 100, label: item.tajuk, resourceId: item.kod, tag: 'kuizen' },
    }],
  }, { issuer: clientId, audience: issuer, issuedAt: iat, expirationTime: iat + 300 });
}

const escapeHtml = (nilai: string) => nilai.replace(/[&<>"']/g, aksara => `&#${aksara.charCodeAt(0)};`);

export function htmlAutoHantar(returnUrl: string, jwt: string, tajuk: string) {
  return '<!doctype html><html lang="en"><meta charset="utf-8"><title>Kuizen</title>'
    + `<form method="post" action="${escapeHtml(returnUrl)}">`
    + `<input type="hidden" name="JWT" value="${escapeHtml(jwt)}">`
    + `<p>${escapeHtml(tajuk)}</p><button type="submit">Continue to Moodle</button></form>`
    + '<script>document.forms[0].submit()</script></html>';
}
