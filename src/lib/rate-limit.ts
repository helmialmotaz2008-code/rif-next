import { createHash } from 'node:crypto';
import { getPool } from '@/lib/db';

function digest(value: string) {
  return createHash('sha256').update(value).digest('hex');
}
function requestIp(request: Request) {
  const headers = request.headers;
  return headers.get('x-vercel-forwarded-for')?.split(',')[0]?.trim()
    || headers.get('x-forwarded-for')?.split(',')[0]?.trim()
    || 'unknown';
}

// Atomic PostgreSQL fixed-window limiter shared across serverless instances.
export async function checkRateLimit(request: Request, scope: string, identity: string, limit: number, windowSeconds: number) {
  const key = digest(`${scope}:${identity.toLowerCase()}`);
  const ipKey = digest(`${scope}:ip:${requestIp(request)}`);
  const keys = [key, ipKey];
  const results = await Promise.all(keys.map(bucket => getPool().query(
    `INSERT INTO auth_rate_limits (bucket_key, window_started_at, attempts)
     VALUES ($1, NOW(), 1)
     ON CONFLICT (bucket_key) DO UPDATE SET
       attempts = CASE WHEN auth_rate_limits.window_started_at < NOW() - ($2 * INTERVAL '1 second')
                       THEN 1 ELSE auth_rate_limits.attempts + 1 END,
       window_started_at = CASE WHEN auth_rate_limits.window_started_at < NOW() - ($2 * INTERVAL '1 second')
                                THEN NOW() ELSE auth_rate_limits.window_started_at END
     RETURNING attempts`,
    [bucket, windowSeconds],
  )));
  return results.every(result => Number(result.rows[0]?.attempts ?? 0) <= limit);
}
