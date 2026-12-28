import { ensureReady, getPool, recordActivity } from '@/lib/db';
import { checkRateLimit } from '@/lib/rate-limit';
import { createUserSession, verifyPassword } from '@/lib/user-auth';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  try {
    const body = await request.json() as { email?: string; password?: string };
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    if (!email || !password || email.length > 254 || password.length > 128) return Response.json({ error: 'أدخل البريد وكلمة المرور.' }, { status: 400 });
    await ensureReady();
    if (!await checkRateLimit(request, 'login', email, 8, 900)) {
      return Response.json({ error: 'محاولات كثيرة. انتظر 15 دقيقة ثم حاول مجددًا.' }, { status: 429 });
    }
    const { rows } = await getPool().query(
      'SELECT id,name,email,password_hash,status FROM app_users WHERE email=$1 LIMIT 1', [email],
    );
    const row = rows[0] as { id: string; name: string; email: string; password_hash: string | null; status: string } | undefined;
    if (!row || !row.password_hash || !verifyPassword(password, row.password_hash)) return Response.json({ error: 'البريد أو كلمة المرور غير صحيحة.' }, { status: 401 });
    if (row.status === 'blocked') return Response.json({ error: 'هذا الحساب محظور. تواصل مع إدارة رفّ.' }, { status: 403 });
    await getPool().query('UPDATE app_users SET last_login_at=NOW(), last_activity_at=NOW(), login_count=login_count+1 WHERE id=$1', [row.id]);
    await recordActivity(row.id, 'login');
    const user = { id: row.id, name: row.name, email: row.email };
    await createUserSession(user);
    return Response.json({ user });
  } catch { return Response.json({ error: 'تعذر تسجيل الدخول.' }, { status: 500 }); }
}
