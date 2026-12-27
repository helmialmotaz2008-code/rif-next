import { ensureReady, getPool } from '@/lib/db';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

export async function GET() {
  try {
    await ensureReady();
    await getPool().query('SELECT 1');
    return Response.json({ ok: true, storage: 'postgres' });
  } catch {
    return Response.json({ ok: false, storage: 'postgres' }, { status: 500 });
  }
}
