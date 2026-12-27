import { randomUUID } from 'node:crypto';
import { ensureReady, insertContent, CATEGORY_LABELS, recordActivity, getPool } from '@/lib/db';
import { isAdminRequest } from '@/lib/admin-auth';
import { getCurrentUser } from '@/lib/user-auth';
import { checkRateLimit } from '@/lib/rate-limit';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;

const MAX_FILE_SIZE = 10 * 1024 * 1024;
const MAX_USER_STORAGE = 100 * 1024 * 1024;
const MAX_TOTAL_UPLOAD_STORAGE = 1024 * 1024 * 1024;

export async function POST(request: Request) {
  const admin = await isAdminRequest();
  const user = admin ? null : await getCurrentUser();
  if (!admin && !user) return Response.json({ error: 'سجّل الدخول لرفع المحتوى.' }, { status: 401 });
  try {
    await ensureReady();
    if (!await checkRateLimit(request, 'upload', user?.id ?? 'admin', 10, 3600)) {
      return Response.json({ error: 'تجاوزت حد رفع الملفات. حاول بعد ساعة.' }, { status: 429 });
    }
    const form = await request.formData();
    const title = String(form.get('title') ?? '').trim();
    const description = String(form.get('description') ?? '').trim();
    const category = String(form.get('category') ?? '');
    const visibility = String(form.get('visibility') ?? 'public');
    const file = form.get('file');
    if (!(file instanceof File)) throw new Error('اختر ملفًا للرفع.');
    if (!title || title.length > 120) throw new Error('العنوان مطلوب ولا يتجاوز 120 حرفًا.');
    if (!description || description.length > 500) throw new Error('الوصف مطلوب ولا يتجاوز 500 حرفًا.');
    if (!Object.prototype.hasOwnProperty.call(CATEGORY_LABELS, category)) throw new Error('نوع المحتوى غير صحيح.');
    if (!['public', 'private'].includes(visibility)) throw new Error('إعداد الخصوصية غير صحيح.');
    if (file.size > MAX_FILE_SIZE) throw new Error('حجم الملف يتجاوز 10 ميغابايت.');
    if (user) {
      const usage = await getPool().query(
        "SELECT COALESCE(SUM(file_size),0)::bigint AS bytes FROM content_items WHERE owner_id=$1 AND storage='local'",
        [user.id],
      );
      if (Number(usage.rows[0]?.bytes ?? 0) + file.size > MAX_USER_STORAGE) {
        throw new Error('وصل حسابك إلى الحد الأقصى لمساحة الملفات (100 ميغابايت).');
      }
    }
    const total = await getPool().query(
      "SELECT COALESCE(SUM(file_size),0)::bigint AS bytes FROM content_items WHERE storage='local'",
    );
    if (Number(total.rows[0]?.bytes ?? 0) + file.size > MAX_TOTAL_UPLOAD_STORAGE) {
      throw new Error('مساحة تخزين الملفات في الموقع ممتلئة مؤقتًا.');
    }
    const buffer = Buffer.from(await file.arrayBuffer());
    const id = randomUUID();
    const item = await insertContent({
      id, title, description, category, url: `/api/files/${id}`,
      meta: `${CATEGORY_LABELS[category]} · ملف مرفوع`, source: 'user', storage: 'local',
      fileName: file.name, fileData: buffer, fileSize: buffer.length,
      ownerId: user?.id ?? null, visibility: visibility as 'public' | 'private',
    });
    await recordActivity(user?.id ?? null, 'file_uploaded', { contentId: item.id, title: item.title, bytes: buffer.length }, admin ? 'admin' : 'user');
    return Response.json(item, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'تعذر رفع الملف.';
    const status = message.includes('10 ميغابايت') ? 413 : message.includes('مساحة') ? 507 : 400;
    return Response.json({ error: message }, { status });
  }
}
