import { BlockList, isIP } from 'node:net';

const hosHttpTempatan = /^http:\/\/(localhost|host\.docker\.internal)(:[0-9]{1,5})?$/;

const ipv4Dalaman = new BlockList();
ipv4Dalaman.addSubnet('0.0.0.0', 8);
ipv4Dalaman.addSubnet('10.0.0.0', 8);
ipv4Dalaman.addSubnet('100.64.0.0', 10);
ipv4Dalaman.addSubnet('127.0.0.0', 8);
ipv4Dalaman.addSubnet('169.254.0.0', 16);
ipv4Dalaman.addSubnet('172.16.0.0', 12);
ipv4Dalaman.addSubnet('192.168.0.0', 16);
ipv4Dalaman.addSubnet('198.18.0.0', 15);
ipv4Dalaman.addSubnet('224.0.0.0', 3);

const ipv6Global = new BlockList();
ipv6Global.addSubnet('2000::', 3, 'ipv6');
const ipv6Khas = new BlockList();
ipv6Khas.addSubnet('2001::', 23, 'ipv6');
ipv6Khas.addSubnet('2002::', 16, 'ipv6');

function benarkanHttpTempatan() {
  return process.env.NODE_ENV !== 'production' && process.env.LTI_ALLOW_LOCAL_HTTP === '1';
}

function ialahHosDalaman(hostname: string) {
  const hos = hostname.toLowerCase().replace(/\.+$/, '').replace(/^\[|\]$/g, '');
  const versiIp = isIP(hos);
  if (versiIp === 4) return ipv4Dalaman.check(hos);
  if (versiIp === 6) return !ipv6Global.check(hos, 'ipv6') || ipv6Khas.check(hos, 'ipv6');

  return !hos.includes('.') || /(?:^|\.)(?:localhost|local|internal|lan|home|corp|home\.arpa)$/.test(hos);
}

// Pengesahan ini menyemak nama hos dan IP literal tanpa membuat permintaan rangkaian.
export function sahkanUrlPlatformLti(nilai: string): URL {
  const ralat = 'LTI platform URL must use HTTPS with a public host.';
  const authority = /^https?:\/\/[^/?#]+/i.exec(nilai)?.[0];
  if (!authority || authority.includes('@') || /[\s\\\u0000-\u001f\u007f]/.test(nilai)) {
    throw new Error(ralat);
  }

  let url: URL;
  try {
    url = new URL(nilai);
  } catch {
    throw new Error(ralat);
  }

  if (benarkanHttpTempatan() && hosHttpTempatan.test(authority)) return url;
  if (url.protocol !== 'https:' || ialahHosDalaman(url.hostname)) throw new Error(ralat);
  return url;
}

export function muatKonfigLti() {
  const baseUrl = process.env.LTI_TOOL_BASE_URL?.trim();
  const urlTempatan = baseUrl && benarkanHttpTempatan() && hosHttpTempatan.test(baseUrl.replace(/\/$/, ''));
  if (baseUrl !== 'https://kuizen.fun' && baseUrl !== 'https://kuizen.fun/' && !urlTempatan) {
    throw new Error('LTI_TOOL_BASE_URL must be https://kuizen.fun. Local HTTP requires explicit opt-in outside production.');
  }

  const origin = new URL(baseUrl).origin;
  return {
    baseUrl: origin,
    loginUrl: new URL('/lti/login', origin).href,
    launchUrl: new URL('/lti/launch', origin).href,
    deepLinkUrl: new URL('/lti/deeplink', origin).href,
    jwksUrl: new URL('/lti/jwks', origin).href,
  };
}
