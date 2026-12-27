import { createHmac, randomBytes, scryptSync, timingSafeEqual } from 'node:crypto';
import { cookies } from 'next/headers';
import { getPool } from '@/lib/db';

const COOKIE_NAME = 'riff_user_session';
const SESSION_SECONDS = 60 * 60 * 24 * 14;
export interface SessionUser { id: string; email: string; name: string; }

function secret() {
  const value = process.env.ADMIN_SESSION_SECRET;
  if (!value || value.length < 32) throw new Error('Session signing secret is not configured.');
  return value;
}
function sign(payload: string) { return createHmac('sha256', secret()).update(payload).digest('base64url'); }
function equal(a: string, b: string) {
  const x = Buffer.from(a); const y = Buffer.from(b);
  return x.length === y.length && timingSafeEqual(x, y);
}
export function hashPassword(password: string) {
  const salt = randomBytes(16).toString('hex');
  const hash = scryptSync(password, salt, 64).toString('hex');
  return `scrypt:${salt}:${hash}`;
}
export function verifyPassword(password: string, stored: string) {
  const [algorithm, salt, expected] = stored.split(':');
  if (algorithm !== 'scrypt' || !salt || !expected) return false;
  const actual = scryptSync(password, salt, 64).toString('hex');
  return equal(actual, expected);
}
export async function createUserSession(user: SessionUser) {
  const payload = Buffer.from(JSON.stringify({ ...user, exp: Math.floor(Date.now() / 1000) + SESSION_SECONDS })).toString('base64url');
  const jar = await cookies();
  jar.set(COOKIE_NAME, `${payload}.${sign(payload)}`, {
    httpOnly: true, secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax', path: '/', maxAge: SESSION_SECONDS,
  });
}
export async function getCurrentUser(): Promise<SessionUser | null> {
  const token = (await cookies()).get(COOKIE_NAME)?.value;
  if (!token) return null;
  const [payload, mac] = token.split('.');
  if (!payload || !mac) return null;
  try {
    if (!equal(sign(payload), mac)) return null;
    const data = JSON.parse(Buffer.from(payload, 'base64url').toString('utf8')) as SessionUser & { exp?: number };
    if (!data.id || !data.email || !data.name || !data.exp || data.exp <= Math.floor(Date.now() / 1000)) return null;
    // Check the account status on every authenticated request so a block takes effect immediately.
    const { rows } = await getPool().query(
      "SELECT id, name, email FROM app_users WHERE id=$1 AND status='active' LIMIT 1", [data.id],
    );
    const active = rows[0] as SessionUser | undefined;
    return active ? { id: active.id, email: active.email, name: active.name } : null;
  } catch { return null; }
}
export async function clearUserSession() {
  (await cookies()).set(COOKIE_NAME, '', {
    httpOnly: true, secure: process.env.NODE_ENV === 'production',
    sameSite: 'lax', path: '/', maxAge: 0,
  });
}
