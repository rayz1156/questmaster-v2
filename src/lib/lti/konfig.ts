export function muatKonfigLti() {
  const baseUrl = process.env.LTI_TOOL_BASE_URL?.trim();
  if (baseUrl !== 'https://kuizen.fun' && baseUrl !== 'https://kuizen.fun/') {
    throw new Error('LTI_TOOL_BASE_URL must be https://kuizen.fun.');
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
