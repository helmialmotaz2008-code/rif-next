import { randomUUID } from 'node:crypto';
import { ensureReady, insertContent, listContent, CATEGORY_LABELS } from '@/lib/db';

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
  } catch {
    throw new Error('أدخل رابطًا صحيحًا يبدأ بـ http أو https.');
  }
}

export async function GET() {
  await ensureReady();
  return Response.json(await listContent());
}

export async function POST(request: Request) {
  try {
    await ensureReady();
    const body = (await request.json()) as Record<string, unknown>;
    const metadata = validateMetadata(body);
    const url = validateUrl(body?.url);
    const item = await insertContent({
      id: randomUUID(),
      ...metadata,
      url,
      meta: `${CATEGORY_LABELS[metadata.category]} · رابط خارجي`,
      source: 'user',
      storage: 'external',
    });
    return Response.json(item, { status: 201 });
  } catch (error) {
    const message = error instanceof Error ? error.message : 'تعذر إتمام العملية.';
    return Response.json({ error: message }, { status: 400 });
  }
}
