import { ensureReady, getFileByName } from '@/lib/db';
import { getCurrentUser } from '@/lib/user-auth';
import { isAdminRequest } from '@/lib/admin-auth';
export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';
export async function GET(_request: Request, { params }: { params: Promise<{ name: string }> }) {
  await ensureReady();
  const { name } = await params;
  if (!/^[A-Za-z0-9._-]+$/.test(name)) return new Response(null, { status: 404 });
  const file = await getFileByName(name);
  if (!file) return new Response(null, { status: 404 });
  if (file.visibility === 'private') {
    const admin = await isAdminRequest();
    const user = admin ? null : await getCurrentUser();
    if (!admin && (!user || user.id !== file.ownerId)) return new Response(null, { status: 404 });
  }
  return new Response(new Uint8Array(file.data), {
    headers: {
      'Content-Type': 'application/octet-stream',
      'Content-Length': String(file.size),
      'Content-Disposition': `attachment; filename="${encodeURIComponent(file.fileName)}"`,
      'Cache-Control': 'private, no-store',
    },
  });
}
