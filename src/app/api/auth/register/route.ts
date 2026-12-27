import { randomUUID } from 'node:crypto';
import { ensureReady, getPool, recordActivity } from '@/lib/db';
import { checkRateLimit } from '@/lib/rate-limit';
import { createUserSession, hashPassword } from '@/lib/user-auth';
export const runtime = 'nodejs';
export async function POST(request: Request) {
  try {
    const body = await request.json() as { name?: string; email?: string; password?: string };
    const name = String(body.name ?? '').trim();
    const email = String(body.email ?? '').trim().toLowerCase();
    const password = String(body.password ?? '');
    if (name.length < 2 || name.length > 80) return Response.json({ error: 'الاسم يجب أن يكون بين حرفين و80 حرفًا.' }, { status: 400 });
    if (!/^[^\\s@]+@[^\\s@]+\\.[^\\s@]+$/.test(email) || email.length > 254) return Response.json({ error: 'أدخل بريدًا إلكترونيًا صحيحًا.' }, { status: 400 });
    if (password.length < 8 || password.length > 128) return Response.json({ error: 'كلمة المرور يجب ألا تقل عن 8 أحرف.' }, { status: 400 });
    await ensureReady();
    if (!await checkRateLimit(request, 'register', 'signup', 5, 3600)) {
      return Response.json({ error: 'تم تجاوز عدد محاولات إنشاء الحساب. حاول بعد ساعة.' }, { status: 429 });
    }
    const id = randomUUID();
    const { rows } = await getPool().query(
      "INSERT INTO app_users (id,name,email,password_hash,status) VALUES ($1,$2,$3,$4,'active') RETURNING id,name,email",
      [id, name, email, hashPassword(password)],
    );
    const user = rows[0] as { id: string; name: string; email: string };
    await recordActivity(id, 'register');
    await createUserSession(user);
    return Response.json({ user }, { status: 201 });
  } catch (error) {
    const message = error instanceof Error && 'code' in error && error.code === '23505'
      ? 'هذا البريد مسجّل بالفعل.' : 'تعذر إنشاء الحساب. حاول مرة أخرى.';
    return Response.json({ error: message }, { status: 400 });
  }
}
