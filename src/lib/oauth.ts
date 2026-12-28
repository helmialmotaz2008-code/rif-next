import { createHash, createPublicKey, randomBytes, verify } from 'node:crypto';
import type { OAuthProvider } from '@/lib/oauth-db';

export type OAuthProfile = { id: string; email: string; name: string };

export function randomOAuthValue() {
  return randomBytes(32).toString('base64url');
}
export function safeOAuthNext(value: string | null) {
  if (!value || !value.startsWith('/') || value.startsWith('//') || value.includes('\\\\')) return '/';
  return value.slice(0, 1500);
}
export function oauthCallbackUrl(provider: OAuthProvider, origin: string) {
  return new URL(`/api/auth/oauth/${provider}/callback`, origin).toString();
}
export function getOAuthConfig(provider: OAuthProvider) {
  if (provider === 'google') {
    const clientId = process.env.GOOGLE_CLIENT_ID;
    const clientSecret = process.env.GOOGLE_CLIENT_SECRET;
    if (!clientId || !clientSecret) throw new Error('OAUTH_NOT_CONFIGURED');
    return { clientId, clientSecret };
  }
  const clientId = process.env.FACEBOOK_APP_ID;
  const clientSecret = process.env.FACEBOOK_APP_SECRET;
  if (!clientId || !clientSecret) throw new Error('OAUTH_NOT_CONFIGURED');
  return { clientId, clientSecret };
}

function decodeJwtPart(part: string) {
  return JSON.parse(Buffer.from(part, 'base64url').toString('utf8')) as Record<string, unknown>;
}

async function googleProfile(code: string, origin: string, stateNonce: string, codeVerifier: string): Promise<OAuthProfile> {
  const { clientId, clientSecret } = getOAuthConfig('google');
  const tokenResponse = await fetch('https://oauth2.googleapis.com/token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      code, client_id: clientId, client_secret: clientSecret,
      redirect_uri: oauthCallbackUrl('google', origin), grant_type: 'authorization_code', code_verifier: codeVerifier,
    }),
    cache: 'no-store',
  });
  const tokens = await tokenResponse.json() as { id_token?: string; error?: string };
  if (!tokenResponse.ok || !tokens.id_token) throw new Error('OAUTH_TOKEN_FAILED');

  const parts = tokens.id_token.split('.');
  if (parts.length !== 3) throw new Error('OAUTH_TOKEN_INVALID');
  const header = decodeJwtPart(parts[0]);
  const claims = decodeJwtPart(parts[1]);
  if (header.alg !== 'RS256' || typeof header.kid !== 'string') throw new Error('OAUTH_TOKEN_INVALID');

  const keysResponse = await fetch('https://www.googleapis.com/oauth2/v3/certs', { cache: 'no-store' });
  if (!keysResponse.ok) throw new Error('OAUTH_KEYS_FAILED');
  const keys = await keysResponse.json() as { keys?: Array<Record<string, unknown>> };
  const jwk = keys.keys?.find(key => key.kid === header.kid && key.kty === 'RSA');
  if (!jwk) throw new Error('OAUTH_KEY_NOT_FOUND');
  const publicKey = createPublicKey({ key: jwk as JsonWebKey, format: 'jwk' });
  const validSignature = verify(
    'RSA-SHA256',
    Buffer.from(`${parts[0]}.${parts[1]}`),
    publicKey,
    Buffer.from(parts[2], 'base64url'),
  );
  const now = Math.floor(Date.now() / 1000);
  const issuerValid = claims.iss === 'https://accounts.google.com' || claims.iss === 'accounts.google.com';
  const audienceValid = claims.aud === clientId || (Array.isArray(claims.aud) && claims.aud.includes(clientId));
  if (!validSignature || !issuerValid || !audienceValid || Number(claims.exp) <= now ||
      claims.nonce !== stateNonce || claims.email_verified !== true ||
      typeof claims.sub !== 'string' || typeof claims.email !== 'string') {
    throw new Error('OAUTH_TOKEN_INVALID');
  }
  return { id: claims.sub, email: claims.email, name: typeof claims.name === 'string' ? claims.name : claims.email };
}

async function facebookProfile(code: string, origin: string): Promise<OAuthProfile> {
  const { clientId, clientSecret } = getOAuthConfig('facebook');
  const tokenResponse = await fetch('https://graph.facebook.com/v23.0/oauth/access_token', {
    method: 'POST',
    headers: { 'Content-Type': 'application/x-www-form-urlencoded' },
    body: new URLSearchParams({
      client_id: clientId, client_secret: clientSecret, code,
      redirect_uri: oauthCallbackUrl('facebook', origin),
    }),
    cache: 'no-store',
  });
  const tokenData = await tokenResponse.json() as { access_token?: string };
  if (!tokenResponse.ok || !tokenData.access_token) throw new Error('OAUTH_TOKEN_FAILED');

  const debugUrl = new URL('https://graph.facebook.com/debug_token');
  debugUrl.searchParams.set('input_token', tokenData.access_token);
  debugUrl.searchParams.set('access_token', `${clientId}|${clientSecret}`);
  const debugResponse = await fetch(debugUrl, { cache: 'no-store' });
  const debug = await debugResponse.json() as { data?: { is_valid?: boolean; app_id?: string; user_id?: string; expires_at?: number } };
  if (!debugResponse.ok || debug.data?.is_valid !== true || debug.data.app_id !== clientId ||
      !debug.data.user_id || (debug.data.expires_at && debug.data.expires_at <= Math.floor(Date.now() / 1000))) {
    throw new Error('OAUTH_TOKEN_INVALID');
  }

  const profileUrl = new URL('https://graph.facebook.com/me');
  profileUrl.searchParams.set('fields', 'id,name,email');
  profileUrl.searchParams.set('access_token', tokenData.access_token);
  const profileResponse = await fetch(profileUrl, { cache: 'no-store' });
  const profile = await profileResponse.json() as { id?: string; name?: string; email?: string };
  if (!profileResponse.ok || !profile.id || profile.id !== debug.data.user_id || !profile.email) {
    throw new Error('OAUTH_EMAIL_REQUIRED');
  }
  return { id: profile.id, email: profile.email, name: profile.name || profile.email };
}

export async function exchangeOAuthCode(
  provider: OAuthProvider, code: string, origin: string, nonce: string, codeVerifier: string,
): Promise<OAuthProfile> {
  // Keep the nonce bound to the Google ID token; Facebook uses the state cookie.
  if (provider === 'google') return googleProfile(code, origin, nonce, codeVerifier);
  return facebookProfile(code, origin);
}

export function pkceChallenge(verifier: string) {
  return createHash('sha256').update(verifier).digest('base64url');
}
