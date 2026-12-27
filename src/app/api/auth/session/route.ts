import { getCurrentUser } from '@/lib/user-auth';
import { isAdminRequest } from '@/lib/admin-auth';
export const dynamic = 'force-dynamic';
export async function GET() {
  const admin = await isAdminRequest();
  const user = admin ? null : await getCurrentUser();
  return Response.json({ authenticated: Boolean(user), user, admin }, { headers: { 'Cache-Control': 'no-store' } });
}
