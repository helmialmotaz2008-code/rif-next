import { randomUUID } from 'node:crypto';
import { ensureReady, insertContent, CATEGORY_LABELS, recordActivity } from '@/lib/db';
import { isAdminRequest } from '@/lib/admin-auth';
import { getCurrentUser } from '@/lib/user-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export const maxDuration = 60;
const MAX_FILE_SIZE = 200 * 1024 * 1024;

export async function POST(request: Request) {
  const admin = await isAdminRequest();
  const user = admin ? null : await getCurrentUser();
  if (!admin && !user) return Response.json({ error: 'سجّل الدخول لرفع المحتوى.' }, { status: 401 });
  try {
    await ensureReady();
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
    const buffer = Buffer.from(await file.arrayBuffer());
    if (buffer.length > MAX_FILE_SIZE) throw new Error('حجم الملف يتجاوز 200 ميغابايت.');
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
    return Response.json({ error: message }, { status: message.includes('ميغابايت') ? 413 : 400 });
  }
}
