import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { getOAuthConfig, oauthCallbackUrl, pkceChallenge, randomOAuthValue, safeOAuthNext } from '@/lib/oauth';
import type { OAuthProvider } from '@/lib/oauth-db';

export const runtime = 'nodejs';
const cookieOptions = {
  httpOnly: true, secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const, path: '/api/auth/oauth', maxAge: 600,
};

export async function GET(request: Request, context: { params: Promise<{ provider: string }> }) {
  const { provider: rawProvider } = await context.params;
  if (rawProvider !== 'google' && rawProvider !== 'facebook') {
    return NextResponse.redirect(new URL('/login?oauth_error=provider', request.url));
  }
  const provider = rawProvider as OAuthProvider;
  try {
    const { clientId } = getOAuthConfig(provider);
    const state = randomOAuthValue();
    const nonce = randomOAuthValue();
    const codeVerifier = randomOAuthValue();
    const next = safeOAuthNext(new URL(request.url).searchParams.get('next'));
    const jar = await cookies();
    jar.set(`rif_oauth_${provider}`, Buffer.from(JSON.stringify({ state, nonce, codeVerifier, next })).toString('base64url'), cookieOptions);

    const authorizeUrl = provider === 'google'
      ? new URL('https://accounts.google.com/o/oauth2/v2/auth')
      : new URL('https://www.facebook.com/v23.0/dialog/oauth');
    authorizeUrl.searchParams.set('client_id', clientId);
    authorizeUrl.searchParams.set('redirect_uri', oauthCallbackUrl(provider, new URL(request.url).origin));
    authorizeUrl.searchParams.set('response_type', 'code');
    authorizeUrl.searchParams.set('state', state);
    authorizeUrl.searchParams.set('scope', provider === 'google' ? 'openid email profile' : 'email,public_profile');
    if (provider === 'google') {
      authorizeUrl.searchParams.set('nonce', nonce);
      authorizeUrl.searchParams.set('code_challenge', pkceChallenge(codeVerifier));
      authorizeUrl.searchParams.set('code_challenge_method', 'S256');
    }
    return NextResponse.redirect(authorizeUrl);
  } catch {
    return NextResponse.redirect(new URL('/login?oauth_error=not_configured', request.url));
  }
}
