import { randomUUID } from 'node:crypto';
import { ensureReady, getPool } from '@/lib/db';
import { createUserSession, hashPassword } from '@/lib/user-auth';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  try {
    const body = await request.json() as { name?: string; email?: string; password?: string };
    const name = String(body.name ?? '').trim();
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    if (name.length < 2 || name.length > 80) return Response.json({ error: 'الاسم يجب أن يكون بين حرفين و80 حرفًا.' }, { status: 400 });
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email) || email.length > 254) return Response.json({ error: 'أدخل بريدًا إلكترونيًا صحيحًا.' }, { status: 400 });
    if (password.length < 8 || password.length > 128) return Response.json({ error: 'كلمة المرور يجب ألا تقل عن 8 أحرف.' }, { status: 400 });
    await ensureReady();
    const id = randomUUID();
    const { rows } = await getPool().query(
      'INSERT INTO app_users (id, name, email, password_hash) VALUES ($1,$2,$3,$4) RETURNING id,name,email',
      [id, name, email, hashPassword(password)],
    );
    const user = rows[0] as { id: string; name: string; email: string };
    await createUserSession(user);
    return Response.json({ user }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error && 'code' in error && error.code === '23505'
      ? 'هذا البريد مسجّل بالفعل.' : 'تعذر إنشاء الحساب. حاول مرة أخرى.';
    return Response.json({ error: message }, { status: 400 });
  }
}
