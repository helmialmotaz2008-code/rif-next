import { ensureReady, getPool } from '@/lib/db';
import { createUserSession, verifyPassword } from '@/lib/user-auth';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  try {
    const body = await request.json() as { email?: string; password?: string };
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    if (!email || !password || email.length > 254 || password.length > 128) return Response.json({ error: 'أدخل البريد وكلمة المرور.' }, { status: 400 });
    await ensureReady();
    const { rows } = await getPool().query('SELECT id,name,email,password_hash FROM app_users WHERE email=$1 LIMIT 1', [email]);
    const row = rows[0] as { id: string; name: string; email: string; password_hash: string } | undefined;
    if (!row || !verifyPassword(password, row.password_hash)) return Response.json({ error: 'البريد أو كلمة المرور غير صحيحة.' }, { status: 401 });
    const user = { id: row.id, name: row.name, email: row.email };
    await createUserSession(user);
    return Response.json({ user });
  } catch { return Response.json({ error: 'تعذر تسجيل الدخول.' }, { status: 500 }); }
}
