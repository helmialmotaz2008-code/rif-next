import { ensureReady, getPool } from '@/lib/db';
import { isAdminRequest } from '@/lib/admin-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(request: Request) {
  if (!await isAdminRequest()) return Response.json({ error: 'غير مصرح.' }, { status: 401 });
  try {
    await ensureReady();
    const url = new URL(request.url);
    const page = Math.max(1, Number(url.searchParams.get('page') || 1));
    const limit = Math.min(50, Math.max(10, Number(url.searchParams.get('limit') || 25)));
    const search = (url.searchParams.get('q') || '').trim().slice(0, 100);
    const offset = (page - 1) * limit;
    const pattern = `%${search.replace(/[\\%_]/g, '\\$&')}%`;
    const [statsResult, usersResult, countResult, activityResult] = await Promise.all([
      getPool().query(`
        SELECT
          (SELECT COUNT(*)::int FROM app_users) AS users_total,
          (SELECT COUNT(*)::int FROM app_users WHERE status='active') AS users_active,
          (SELECT COUNT(*)::int FROM app_users WHERE status='blocked') AS users_blocked,
          (SELECT COUNT(*)::int FROM content_items) AS content_total,
          (SELECT COUNT(*)::int FROM content_items WHERE visibility='public') AS content_public,
          (SELECT COUNT(*)::int FROM content_items WHERE visibility='private') AS content_private,
          (SELECT COUNT(*)::int FROM activity_events WHERE created_at >= NOW() - INTERVAL '24 hours') AS events_24h
      `),
      getPool().query(`
        SELECT u.id,u.name,u.email,u.status,u.created_at,u.last_login_at,u.last_activity_at,
               u.login_count,u.blocked_at,u.blocked_reason,COUNT(c.id)::int AS content_count
        FROM app_users u LEFT JOIN content_items c ON c.owner_id=u.id
        WHERE ($1='' OR u.name ILIKE $2 OR u.email ILIKE $2)
        GROUP BY u.id
        ORDER BY u.created_at DESC
        LIMIT $3 OFFSET $4
      `, [search, pattern, limit, offset]),
      getPool().query("SELECT COUNT(*)::int AS total FROM app_users WHERE ($1='' OR name ILIKE $2 OR email ILIKE $2)", [search, pattern]),
      getPool().query(`
        SELECT e.id,e.user_id,e.actor_type,e.action,e.details,e.created_at,u.name AS user_name,u.email AS user_email
        FROM activity_events e LEFT JOIN app_users u ON u.id=e.user_id
        ORDER BY e.created_at DESC LIMIT 40
      `),
    ]);
    return Response.json({
      stats: statsResult.rows[0],
      users: usersResult.rows,
      total: countResult.rows[0]?.total ?? 0,
      page, limit,
      activity: activityResult.rows,
    }, { headers: { 'Cache-Control': 'no-store' } });
  } catch {
    return Response.json({ error: 'تعذر تحميل بيانات لوحة الإدارة.' }, { status: 500 });
  }
}

export async function PATCH(request: Request) {
  if (!await isAdminRequest()) return Response.json({ error: 'غير مصرح.' }, { status: 401 });
  try {
    await ensureReady();
    const body = await request.json() as { userId?: string; blocked?: boolean; reason?: string };
    const userId = String(body.userId ?? '').trim();
    if (!userId || typeof body.blocked !== 'boolean') return Response.json({ error: 'بيانات الطلب غير صحيحة.' }, { status: 400 });
    const reason = String(body.reason ?? '').trim().slice(0, 300);
    const status = body.blocked ? 'blocked' : 'active';
    const { rows } = await getPool().query(
      `UPDATE app_users SET status=$2, blocked_at=CASE WHEN $2='blocked' THEN NOW() ELSE NULL END,
       blocked_reason=CASE WHEN $2='blocked' THEN NULLIF($3,'') ELSE NULL END
       WHERE id=$1 RETURNING id,name,email,status,blocked_at,blocked_reason`,
      [userId, status, reason],
    );
    if (!rows.length) return Response.json({ error: 'المستخدم غير موجود.' }, { status: 404 });
    await getPool().query(
      'INSERT INTO activity_events (user_id,actor_type,action,details) VALUES ($1,\'admin\',$2,$3::jsonb)',
      [userId, body.blocked ? 'account_blocked' : 'account_unblocked', JSON.stringify({ reason })],
    );
    return Response.json({ user: rows[0] });
  } catch {
    return Response.json({ error: 'تعذر تحديث حالة الحساب.' }, { status: 500 });
  }
}
