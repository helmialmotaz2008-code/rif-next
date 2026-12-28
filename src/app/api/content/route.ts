import { randomUUID } from 'node:crypto';
import { ensureReady, insertContent, listVisibleContent, listVisibleContentPage, CATEGORY_LABELS, getPool, recordActivity } from '@/lib/db';
import { isAdminRequest } from '@/lib/admin-auth';
import { getCurrentUser } from '@/lib/user-auth';
import { checkRateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

function validateMetadata(body: Record<string, unknown>) {
  const title = String(body?.title ?? '').trim();
  const description = String(body?.description ?? '').trim();
  const category = String(body?.category ?? '');
  if (!title || title.length > 120) throw new Error('العنوان مطلوب ولا يتجاوز 120 حرفًا.');
  if (!description || description.length > 500) throw new Error('الوصف مطلوب ولا يتجاوز 500 حرفًا.');
  if (!Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, category)) throw new Error('نوع المحتوى غير صحيح.');
  return { title, description, category };
}
function validateUrl(value: unknown): string {
  try {
    const url = new URL(String(value ?? ''));
    if (!['http:', 'https:'].includes(url.protocol)) throw new Error('invalid');
    return url.toString();
  } catch { throw new Error('أدخل رابطًا صحيحًا يبدأ بـ http أو https.'); }
}
function visibilityValue(value: unknown): 'public' | 'private' {
  if (value === undefined || value === null || value === '') return 'public';
  if (value !== 'public' && value !== 'private') throw new Error('إعداد الخصوصية غير صحيح.');
  return value;
}

export async function GET(request: Request) {
  await ensureReady();
  const admin = await isAdminRequest();
  const user = admin ? null : await getCurrentUser();
  const params = new URL(request.url).searchParams;
  const category = params.get('category') ?? undefined;
  const search = params.get('q') ?? undefined;
  const requestedLimit = Number.parseInt(params.get('limit') ?? '48', 10);
  const requestedOffset = Number.parseInt(params.get('offset') ?? '0', 10);
  const result = await listVisibleContentPage(user?.id ?? null, admin, {
    category, search,
    limit: Number.isFinite(requestedLimit) ? requestedLimit : 48,
    offset: Number.isFinite(requestedOffset) ? requestedOffset : 0,
  });
  return Response.json(result, { headers: { 'Cache-Control': 'no-store' } });
}

export async function POST(request: Request) {
  const admin = await isAdminRequest();
  const user = admin ? null : await getCurrentUser();
  if (!admin && !user) return Response.json({ error: 'سجّل الدخول لإضافة المحتوى.' }, { status: 401 });
  try {
    await ensureReady();
    if (!await checkRateLimit(request, 'content-write', user?.id ?? 'admin', 30, 60)) {
      return Response.json({ error: 'عدد العمليات كبير جدًا. انتظر دقيقة ثم حاول.' }, { status: 429 });
    }
    const body = await request.json() as Record<string, unknown>;
    const metadata = validateMetadata(body);
    const url = validateUrl(body.url);
    const item = await insertContent({
      id: randomUUID(), ...metadata, url,
      meta: `${CATEGORY_LABELS[metadata.category]} · رابط خارجي`,
      source: 'user', storage: 'external',
      ownerId: user?.id ?? null,
      visibility: visibilityValue(body.visibility),
    });
    await recordActivity(user?.id ?? null, 'content_created', { contentId: item.id, title: item.title }, admin ? 'admin' : 'user');
    return Response.json(item, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'تعذر إتمام العملية.';
    return Response.json({ error: message }, { status: 400 });
  }
}

export async function PUT(request: Request) {
  const admin = await isAdminRequest();
  const user = admin ? null : await getCurrentUser();
  if (!admin && !user) return Response.json({ error: 'سجّل الدخول أولاً.' }, { status: 401 });
  try {
    await ensureReady();
    const body = await request.json() as Record<string, unknown>;
    const id = String(body.id ?? '').trim();
    const metadata = validateMetadata(body);
    if (!id || id.length > 128) throw new Error('معرّف المنشور غير صحيح.');
    const visibility = body.visibility === undefined ? null : visibilityValue(body.visibility);
    const url = body.url && body.storage === 'external' ? validateUrl(body.url) : null;
    const sql = admin
      ? `UPDATE content_items SET title=$2, description=$3, category=$4,
          url=CASE WHEN storage='external' AND $5::text IS NOT NULL THEN $5 ELSE url END,
          meta=CASE WHEN storage='external' THEN $6 ELSE meta END, visibility=COALESCE($7, visibility)
         WHERE id=$1 RETURNING id`
      : `UPDATE content_items SET title=$2, description=$3, category=$4,
          url=CASE WHEN storage='external' AND $5::text IS NOT NULL THEN $5 ELSE url END,
          meta=CASE WHEN storage='external' THEN $6 ELSE meta END, visibility=$7
         WHERE id=$1 AND owner_id=$8 RETURNING id`;
    const params = [id, metadata.title, metadata.description, metadata.category, url,
      `${CATEGORY_LABELS[metadata.category]} · رابط خارجي`, visibility];
    const { rows } = admin
      ? await getPool().query(sql, params)
      : await getPool().query(sql, [...params, user!.id]);
    if (!rows.length) return Response.json({ error: 'المنشور غير موجود أو لا تملك صلاحية تعديله.' }, { status: 404 });
    await recordActivity(user?.id ?? null, 'content_updated', { contentId: id }, admin ? 'admin' : 'user');
    const visible = await listVisibleContent(user?.id ?? null, admin);
    return Response.json(visible.find(item => item.id === id));
  } catch (error) {
    const message = error instanceof Error ? error.message : 'تعذر تعديل المنشور.';
    return Response.json({ error: message }, { status: 400 });
  }
}

export async function DELETE(request: Request) {
  const admin = await isAdminRequest();
  const user = admin ? null : await getCurrentUser();
  if (!admin && !user) return Response.json({ error: 'سجّل الدخول أولاً.' }, { status: 401 });
  try {
    await ensureReady();
    if (!await checkRateLimit(request, 'content-write', user?.id ?? 'admin', 30, 60)) {
      return Response.json({ error: 'عدد العمليات كبير جدًا. انتظر دقيقة ثم حاول.' }, { status: 429 });
    }
    const body = await request.json() as { id?: string };
    const id = String(body.id ?? '').trim();
    if (!id || id.length > 128) return Response.json({ error: 'معرّف المنشور غير صحيح.' }, { status: 400 });
    const result = admin
      ? await getPool().query('DELETE FROM content_items WHERE id=$1 RETURNING id', [id])
      : await getPool().query('DELETE FROM content_items WHERE id=$1 AND owner_id=$2 RETURNING id', [id, user!.id]);
    if (!result.rowCount) return Response.json({ error: 'المنشور غير موجود أو لا تملك صلاحية حذفه.' }, { status: 404 });
    await recordActivity(user?.id ?? null, 'content_deleted', { contentId: id }, admin ? 'admin' : 'user');
    return Response.json({ ok: true });
  } catch { return Response.json({ error: 'تعذر حذف المنشور.' }, { status: 500 }); }
}
