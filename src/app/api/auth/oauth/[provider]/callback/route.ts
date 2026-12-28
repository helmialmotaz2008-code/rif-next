import { cookies } from 'next/headers';
import { NextResponse } from 'next/server';
import { exchangeOAuthCode, safeOAuthNext } from '@/lib/oauth';
import { ensureReady } from '@/lib/db';
import { ensureOAuthSchema, getOrCreateOAuthUser, type OAuthProvider } from '@/lib/oauth-db';
import { createUserSession } from '@/lib/user-auth';

export const runtime = 'nodejs';
const cookieOptions = {
  httpOnly: true, secure: process.env.NODE_ENV === 'production',
  sameSite: 'lax' as const, path: '/api/auth/oauth', maxAge: 0,
};

function loginRedirect(request: Request, error: string) {
  const url = new URL('/login', request.url);
  url.searchParams.set('oauth_error', error);
  return NextResponse.redirect(url);
}

export async function GET(request: Request, context: { params: Promise<{ provider: string }> }) {
  const { provider: rawProvider } = await context.params;
  if (rawProvider !== 'google' && rawProvider !== 'facebook') return loginRedirect(request, 'provider');
  const provider = rawProvider as OAuthProvider;
  const url = new URL(request.url);
  const jar = await cookies();
  const cookieName = `rif_oauth_${provider}`;
  const stored = jar.get(cookieName)?.value;
  jar.set(cookieName, '', cookieOptions);

  if (url.searchParams.has('error')) return loginRedirect(request, 'cancelled');
  const code = url.searchParams.get('code');
  const returnedState = url.searchParams.get('state');
  if (!stored || !code || !returnedState) return loginRedirect(request, 'state');

  try {
    const stateData = JSON.parse(Buffer.from(stored, 'base64url').toString('utf8')) as {
      state?: string; nonce?: string; codeVerifier?: string; next?: string;
    };
    if (!stateData.state || stateData.state !== returnedState || !stateData.nonce || !stateData.codeVerifier) {
      return loginRedirect(request, 'state');
    }

    const profile = await exchangeOAuthCode(provider, code, url.origin, stateData.nonce, stateData.codeVerifier);
    await ensureReady();
    await ensureOAuthSchema();
    const user = await getOrCreateOAuthUser(provider, profile.id, profile.email, profile.name);
    await createUserSession(user);

    const destination = safeOAuthNext(stateData.next ?? null);
    return NextResponse.redirect(new URL(destination, url.origin));
  } catch (error) {
    const code = error instanceof Error ? error.message : '';
    if (code === 'OAUTH_NOT_CONFIGURED') return loginRedirect(request, 'not_configured');
    if (code === 'OAUTH_EMAIL_EXISTS') return loginRedirect(request, 'email_exists');
    if (code === 'OAUTH_ACCOUNT_BLOCKED') return loginRedirect(request, 'blocked');
    if (code === 'OAUTH_EMAIL_REQUIRED') return loginRedirect(request, 'email_required');
    return loginRedirect(request, 'failed');
  }
}
