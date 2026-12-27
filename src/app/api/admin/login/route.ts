import { createAdminSession, credentialsMatch } from '@/lib/admin-auth';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = await request.json() as { email?: string; password?: string };
    if (typeof body.email !== 'string' || typeof body.password !== 'string' || body.email.length > 254 || body.password.length > 256) {
      return Response.json({ error: 'أدخل البريد وكلمة المرور.' }, { status: 400 });
    }
    if (!credentialsMatch(body.email, body.password)) {
      return Response.json({ error: 'بيانات الدخول غير صحيحة.' }, { status: 401 });
    }
    await createAdminSession(body.email);
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: 'تعذر تسجيل الدخول.' }, { status: 500 });
  }
}
