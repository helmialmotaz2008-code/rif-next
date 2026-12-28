import { ensureReady, getPool, recordActivity } from '@/lib/db';
import { isAdminRequest } from '@/lib/admin-auth';
import { getCurrentUser } from '@/lib/user-auth';
import { checkRateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  await ensureReady();
  const { rows } = await getPool().query(
    `SELECT ci.id AS "contentId", COUNT(*)::int AS views
     FROM activity_events ae
     INNER JOIN content_items ci ON ci.id = ae.details->>'contentId'
     WHERE ae.action = 'content_viewed' AND ci.visibility = 'public'
     GROUP BY ci.id
     ORDER BY views DESC, MAX(ae.created_at) DESC
     LIMIT 6`,
  );
  return Response.json(rows, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const admin = await isAdminRequest();
  const user = admin ? null : await getCurrentUser();
  if (!admin && !user) return Response.json({ error: 'سجّل الدخول أولاً.' }, { status: 401 });

  try {
    await ensureReady();
    if (!await checkRateLimit(request, 'content-view', user?.id ?? 'admin', 60, 60)) {
      return Response.json({ error: 'تم تسجيل عدد كبير من المشاهدات. حاول لاحقًا.' }, { status: 429 });
    }
    const body = await request.json() as { contentId?: string };
    const contentId = String(body.contentId ?? '').trim();
    if (!contentId || contentId.length > 128) {
      return Response.json({ error: 'معرّف المحتوى غير صحيح.' }, { status: 400 });
    }

    const visible = admin
      ? await getPool().query('SELECT id FROM content_items WHERE id = $1', [contentId])
      : await getPool().query(
          "SELECT id FROM content_items WHERE id = $1 AND (visibility = 'public' OR owner_id = $2)",
          [contentId, user!.id],
        );
    if (!visible.rowCount) return Response.json({ error: 'المحتوى غير موجود.' }, { status: 404 });

    await recordActivity(user?.id ?? null, 'content_viewed', { contentId }, admin ? 'admin' : 'user');
    return Response.json({ ok: true });
  } catch {
    return Response.json({ error: 'تعذر تسجيل المشاهدة.' }, { status: 500 });
  }
}
