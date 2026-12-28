import { randomUUID } from 'node:crypto';
import { getPool, recordActivity } from '@/lib/db';

export type OAuthProvider = 'google' | 'facebook';
export type OAuthUser = { id: string; name: string; email: string };

export async function ensureOAuthSchema() {
  const pool = getPool();
  await pool.query('ALTER TABLE app_users ALTER COLUMN password_hash DROP NOT NULL');
  await pool.query(`
    CREATE TABLE IF NOT EXISTS oauth_accounts (
      id TEXT PRIMARY KEY,
      provider TEXT NOT NULL CHECK (provider IN ('google', 'facebook')),
      provider_user_id TEXT NOT NULL,
      user_id TEXT NOT NULL REFERENCES app_users(id) ON DELETE CASCADE,
      email TEXT NOT NULL,
      created_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
      UNIQUE (provider, provider_user_id)
    )
  `);
  await pool.query('CREATE INDEX IF NOT EXISTS oauth_accounts_user_id_idx ON oauth_accounts (user_id)');
}

export async function getOrCreateOAuthUser(
  provider: OAuthProvider,
  providerUserId: string,
  emailInput: string,
  nameInput: string,
): Promise<OAuthUser> {
  const email = emailInput.trim().toLowerCase();
  const name = nameInput.trim().slice(0, 80) || email.split('@')[0] || 'مستخدم رفّ';
  if (!providerUserId || !email || email.length > 254) throw new Error('OAUTH_PROFILE_INVALID');

  const pool = getPool();
  const existing = await pool.query(
    `SELECT u.id, u.name, u.email, u.status
       FROM oauth_accounts a JOIN app_users u ON u.id = a.user_id
      WHERE a.provider = $1 AND a.provider_user_id = $2 LIMIT 1`,
    [provider, providerUserId],
  );
  if (existing.rows[0]) {
    const row = existing.rows[0] as OAuthUser & { status: string };
    if (row.status !== 'active') throw new Error('OAUTH_ACCOUNT_BLOCKED');
    await pool.query('UPDATE app_users SET last_login_at=NOW(), last_activity_at=NOW(), login_count=login_count+1 WHERE id=$1', [row.id]);
    await recordActivity(row.id, 'login_oauth', { provider });
    return { id: row.id, name: row.name, email: row.email };
  }

  // Never auto-link an OAuth identity to an existing password account by email.
  // This prevents account takeover if a provider email is unverified or later changes.
  const sameEmail = await pool.query('SELECT id FROM app_users WHERE LOWER(email)=$1 LIMIT 1', [email]);
  if (sameEmail.rows[0]) throw new Error('OAUTH_EMAIL_EXISTS');

  const id = randomUUID();
  const client = await pool.connect();
  try {
    await client.query('BEGIN');
    await client.query(
      `INSERT INTO app_users (id, name, email, password_hash, status)
       VALUES ($1, $2, $3, NULL, 'active')`,
      [id, name, email],
    );
    await client.query(
      `INSERT INTO oauth_accounts (id, provider, provider_user_id, user_id, email)
       VALUES ($1, $2, $3, $4, $5)`,
      [randomUUID(), provider, providerUserId, id, email],
    );
    await client.query('UPDATE app_users SET last_login_at=NOW(), last_activity_at=NOW(), login_count=1 WHERE id=$1', [id]);
    await client.query('COMMIT');
    await recordActivity(id, 'register_oauth', { provider });
    return { id, name, email };
  } catch (error) {
    await client.query('ROLLBACK');
    // A concurrent callback may have created the same provider identity.
    const raced = await pool.query(
      `SELECT u.id, u.name, u.email, u.status
         FROM oauth_accounts a JOIN app_users u ON u.id = a.user_id
        WHERE a.provider = $1 AND a.provider_user_id = $2 LIMIT 1`,
      [provider, providerUserId],
    );
    if (raced.rows[0]) {
      const row = raced.rows[0] as OAuthUser & { status: string };
      if (row.status !== 'active') throw new Error('OAUTH_ACCOUNT_BLOCKED');
      return { id: row.id, name: row.name, email: row.email };
    }
    throw error;
  } finally {
    client.release();
  }
}
