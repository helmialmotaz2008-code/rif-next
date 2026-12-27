import { ensureReady } from '@/lib/db';
import { checkRateLimit } from '@/lib/rate-limit';
import { createAdminSession, credentialsMatch } from '@/lib/admin-auth';

export const runtime = 'nodejs';

export async function POST(request: Request) {
  try {
    const body = await request.json() as { email?: string; password?: string };
    if (typeof body.email !== 'string' || typeof body.password !== 'string' || body.email.length > 254 || body.password.length > 256) {
      return Response.json({ error: 'أدخل البريد وكلمة المرور.' }, { status: 400 });
    }
    await ensureReady();
    if (!await checkRateLimit(request, 'admin-login', body.email.trim().toLowerCase(), 6, 900)) {
      return Response.json({ error: 'محاولات دخول كثيرة. انتظر 15 دقيقة.' }, { status: 429 });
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
