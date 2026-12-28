import { Pool } from 'pg';
import seedContent from './seed.json';
import type { ContentItem } from './types';

export const CATEGORY_LABELS: Record<string, string> = {
  movies: 'فيلم', games: 'لعبة', stories: 'قصة', research: 'بحث علمي',
};

let _pool: Pool | null = null;

export function getPool(): Pool {
  if (!_pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL is required.');
    _pool = new Pool({
      connectionString,
      ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
      // Keep each serverless instance small; use Neon's -pooler URL for aggregate concurrency.
      max: 3,
      idleTimeoutMillis: 10_000,
      connectionTimeoutMillis: 5_000,
      query_timeout: 20_000,
      statement_timeout: 15_000,
      keepAlive: true,
    });
  }
  return _pool;
}

type Row = {
  id: string; title: string; category: string; description: string; url: string;
  meta: string; cover: string | null; source: string; storage: string;
  file_name: string | null; created_at: string; owner_id?: string | null;
  visibility?: string | null; file_data?: Buffer | null; file_size?: number | null;
};

function mapRow(row: Row): ContentItem {
  return {
    id: row.id, title: row.title, category: row.category as ContentItem['category'],
    description: row.description, url: row.url, meta: row.meta,
    cover: row.cover ?? undefined, source: row.source as ContentItem['source'],
    storage: row.storage as ContentItem['storage'], fileName: row.file_name ?? undefined,
    createdAt: row.created_at, ownerId: row.owner_id ?? undefined,
    visibility: (row.visibility ?? 'public') as ContentItem['visibility'],
  };
}

export async function initDb(): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
    // Serialize first-start schema work across concurrent serverless instances.
    await client.query('SELECT pg_advisory_xact_lock(725194203)');
    await client.query(`
      CREATE TABLE IF NOT EXISTS app_users (
        id TEXT PRIMARY KEY, name VARCHAR(80) NOT NULL,
        email VARCHAR(254) NOT NULL UNIQUE, password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS content_items (
        id TEXT PRIMARY KEY, title VARCHAR(120) NOT NULL,
        category TEXT NOT NULL CHECK (category IN ('movies', 'games', 'stories')),
        description TEXT NOT NULL, url TEXT NOT NULL, meta VARCHAR(255) NOT NULL,
        cover TEXT, source TEXT NOT NULL DEFAULT 'user',
        storage TEXT NOT NULL DEFAULT 'external', file_name TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query("ALTER TABLE content_items DROP CONSTRAINT IF EXISTS content_items_category_check");
    await client.query("ALTER TABLE content_items ADD CONSTRAINT content_items_category_check CHECK (category IN ('movies', 'games', 'stories', 'research'))");
    await client.query('ALTER TABLE content_items ADD COLUMN IF NOT EXISTS file_data BYTEA');
    await client.query('ALTER TABLE content_items ADD COLUMN IF NOT EXISTS file_size INTEGER');
    await client.query('ALTER TABLE content_items ADD COLUMN IF NOT EXISTS owner_id TEXT REFERENCES app_users(id) ON DELETE SET NULL');
    await client.query("ALTER TABLE content_items ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private'))");
    await client.query("ALTER TABLE app_users ADD COLUMN IF NOT EXISTS status TEXT NOT NULL DEFAULT 'active' CHECK (status IN ('active', 'blocked'))");
    await client.query('ALTER TABLE app_users ADD COLUMN IF NOT EXISTS blocked_at TIMESTAMPTZ');
    await client.query('ALTER TABLE app_users ADD COLUMN IF NOT EXISTS blocked_reason TEXT');
    await client.query('ALTER TABLE app_users ADD COLUMN IF NOT EXISTS last_login_at TIMESTAMPTZ');
    await client.query('ALTER TABLE app_users ADD COLUMN IF NOT EXISTS last_activity_at TIMESTAMPTZ');
    await client.query('ALTER TABLE app_users ADD COLUMN IF NOT EXISTS login_count INTEGER NOT NULL DEFAULT 0');
    await client.query(`
      CREATE TABLE IF NOT EXISTS activity_events (
        id BIGSERIAL PRIMARY KEY,
        user_id TEXT REFERENCES app_users(id) ON DELETE SET NULL,
        actor_type TEXT NOT NULL DEFAULT 'user',
        action VARCHAR(60) NOT NULL,
        details JSONB NOT NULL DEFAULT '{}'::jsonb,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS auth_rate_limits (
        bucket_key TEXT PRIMARY KEY,
        window_started_at TIMESTAMPTZ NOT NULL DEFAULT NOW(),
        attempts INTEGER NOT NULL DEFAULT 0
      )
    `);
    await client.query('CREATE INDEX IF NOT EXISTS content_items_created_at_idx ON content_items (created_at DESC)');
    await client.query('CREATE INDEX IF NOT EXISTS content_items_category_created_idx ON content_items (category, created_at DESC)');
    await client.query('CREATE INDEX IF NOT EXISTS content_items_owner_id_idx ON content_items (owner_id)');
    await client.query('CREATE INDEX IF NOT EXISTS content_items_visibility_created_idx ON content_items (visibility, created_at DESC)');
    await client.query('CREATE INDEX IF NOT EXISTS app_users_created_at_idx ON app_users (created_at DESC)');
    await client.query('CREATE INDEX IF NOT EXISTS app_users_status_activity_idx ON app_users (status, last_activity_at DESC)');
    await client.query('CREATE INDEX IF NOT EXISTS activity_events_created_at_idx ON activity_events (created_at DESC)');
    await client.query('CREATE INDEX IF NOT EXISTS activity_events_user_created_idx ON activity_events (user_id, created_at DESC)');
    await client.query("DELETE FROM auth_rate_limits WHERE window_started_at < NOW() - INTERVAL '2 days'");
    await client.query("DELETE FROM activity_events WHERE created_at < NOW() - INTERVAL '180 days'");
    const { rows } = await client.query('SELECT COUNT(*)::int AS count FROM content_items');
    if (rows[0].count === 0) {
      for (let index = 0; index < seedContent.length; index += 1) {
        const item = seedContent[index] as ContentItem;
        await client.query(
          `INSERT INTO content_items
            (id, title, category, description, url, meta, cover, source, storage, created_at, visibility)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, 'public')
           ON CONFLICT (id) DO NOTHING`,
          [item.id, item.title, item.category, item.description, item.url, item.meta,
            item.cover ?? null, item.source, item.storage ?? 'external', new Date(Date.now() - index * 1000)],
        );
      }
    }
    await client.query('COMMIT');
  } catch (error) {
    await client.query('ROLLBACK');
    throw error;
  } finally {
    client.release();
  }
}

let readyPromise: Promise<void> | null = null;
export function ensureReady(): Promise<void> {
  if (!readyPromise) readyPromise = initDb().catch(error => { readyPromise = null; throw error; });
  return readyPromise;
}

export async function listContent(): Promise<ContentItem[]> {
  const { rows } = await getPool().query('SELECT * FROM content_items ORDER BY created_at DESC, id ASC LIMIT 200');
  return (rows as Row[]).map(mapRow);
}

export async function listVisibleContent(userId: string | null, isAdmin: boolean): Promise<ContentItem[]> {
  const query = isAdmin
    ? 'SELECT * FROM content_items ORDER BY created_at DESC, id ASC LIMIT 200'
    : userId
      ? "SELECT * FROM content_items WHERE visibility = 'public' OR owner_id = $1 ORDER BY created_at DESC, id ASC LIMIT 200"
      : "SELECT * FROM content_items WHERE visibility = 'public' ORDER BY created_at DESC, id ASC LIMIT 200";
  const { rows } = userId && !isAdmin ? await getPool().query(query, [userId]) : await getPool().query(query);
  return (rows as Row[]).map(mapRow);
}

export async function listVisibleContentPage(
  userId: string | null,
  isAdmin: boolean,
  options: { category?: string; search?: string; limit?: number; offset?: number } = {},
): Promise<{ items: ContentItem[]; total: number }> {
  const clauses: string[] = [];
  const values: Array<string | number> = [];
  if (!isAdmin) {
    if (userId) {
      values.push(userId);
      clauses.push("(visibility = 'public' OR owner_id = $" + values.length + ")");
    } else {
      clauses.push(`visibility = 'public'`);
    }
  }
  if (options.category && ['movies', 'games', 'stories', 'research'].includes(options.category)) {
    values.push(options.category);
    clauses.push("category = $" + values.length);
  }
  const term = (options.search ?? '').trim().slice(0, 100);
  if (term) {
    values.push(`%${term}%`);
    clauses.push("(title ILIKE $" + values.length + " OR description ILIKE $" + values.length + " OR meta ILIKE $" + values.length + ")");
  }
  const where = clauses.length ? `WHERE ${clauses.join(' AND ')}` : '';
  const pool = getPool();
  const countResult = await pool.query(`SELECT COUNT(*)::int AS total FROM content_items ${where}`, values);
  const limit = Math.max(1, Math.min(100, Math.floor(options.limit ?? 48)));
  const offset = Math.max(0, Math.floor(options.offset ?? 0));
  const pageValues = [...values, limit, offset];
  const { rows } = await pool.query(
    `SELECT * FROM content_items ${where} ORDER BY created_at DESC, id ASC LIMIT $${pageValues.length - 1} OFFSET $${pageValues.length}`,
    pageValues,
  );
  return { items: (rows as Row[]).map(mapRow), total: Number(countResult.rows[0]?.total ?? 0) };
}

interface InsertInput {
  id: string; title: string; category: string; description: string; url: string; meta: string;
  cover?: string | null; source?: string; storage?: string; fileName?: string | null;
  fileData?: Buffer | null; fileSize?: number | null; ownerId?: string | null;
  visibility?: 'public' | 'private';
}

export async function insertContent(item: InsertInput): Promise<ContentItem> {
  const { rows } = await getPool().query(
    `INSERT INTO content_items
      (id, title, category, description, url, meta, cover, source, storage, file_name, file_data, file_size, owner_id, visibility)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12, $13, $14)
     RETURNING *`,
    [item.id, item.title, item.category, item.description, item.url, item.meta,
      item.cover ?? null, item.source ?? 'user', item.storage ?? 'external', item.fileName ?? null,
      item.fileData ?? null, item.fileSize ?? null, item.ownerId ?? null, item.visibility ?? 'public'],
  );
  return mapRow(rows[0] as Row);
}

export async function recordActivity(userId: string | null, action: string, details: Record<string, unknown> = {}, actorType = 'user') {
  try {
    if (userId && actorType === 'user') await getPool().query('UPDATE app_users SET last_activity_at=NOW() WHERE id=$1', [userId]);
    await getPool().query(
      'INSERT INTO activity_events (user_id, actor_type, action, details) VALUES ($1,$2,$3,$4::jsonb)',
      [userId, actorType, action.slice(0, 60), JSON.stringify(details)],
    );
  } catch (error) {
    // Activity tracking must never take down a successful user operation.
    console.error('Activity tracking failed:', error instanceof Error ? error.message : 'unknown error');
  }
}

export async function getFileByName(name: string): Promise<{ data: Buffer; fileName: string; size: number; ownerId: string | null; visibility: 'public' | 'private' } | null> {
  const { rows } = await getPool().query(
    'SELECT file_data, file_name, file_size, owner_id, visibility FROM content_items WHERE url = $1 LIMIT 1',
    [`/api/files/${name}`],
  );
  const row = rows[0] as { file_data: Buffer | null; file_name: string | null; file_size: number | null; owner_id: string | null; visibility: 'public' | 'private' } | undefined;
  if (!row || !row.file_data) return null;
  return { data: row.file_data, fileName: row.file_name ?? name, size: row.file_size ?? row.file_data.length, ownerId: row.owner_id, visibility: row.visibility ?? 'public' };
}
