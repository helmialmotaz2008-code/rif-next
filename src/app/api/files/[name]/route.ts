import { ensureReady, getFileByName } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  await ensureReady();
  const { name } = await params;
  if (!/^[A-Za-z0-9._-]+$/.test(name)) return new Response(null, { status: 404 });
  const file = await getFileByName(name);
  if (!file) return new Response(null, { status: 404 });
  return new Response(new Uint8Array(file.data), {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(file.size),
      'Content-Disposition': `attachment; filename="${encodeURIComponent(file.fileName)}"`,
      'Cache-Control': 'no-store',
    },
  });
}
