import { Pool } from 'pg';
import seedContent from './seed.json';
import type { ContentItem } from './types';

export const CATEGORY_LABELS: Record<string, string> = {
  movies: 'فيلم',
  games: 'لعبة',
  stories: 'قصة',
};

let _pool: Pool | null = null;

export function getPool(): Pool {
  if (!_pool) {
    const connectionString = process.env.DATABASE_URL;
    if (!connectionString) throw new Error('DATABASE_URL is required.');
    _pool = new Pool({
      connectionString,
      ssl: process.env.DATABASE_SSL === 'true' ? { rejectUnauthorized: false } : undefined,
      max: 5,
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
    await client.query(`
      CREATE TABLE IF NOT EXISTS app_users (
        id TEXT PRIMARY KEY,
        name VARCHAR(80) NOT NULL,
        email VARCHAR(254) NOT NULL UNIQUE,
        password_hash TEXT NOT NULL,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query(`
      CREATE TABLE IF NOT EXISTS content_items (
        id TEXT PRIMARY KEY,
        title VARCHAR(120) NOT NULL,
        category TEXT NOT NULL CHECK (category IN ('movies', 'games', 'stories')),
        description TEXT NOT NULL,
        url TEXT NOT NULL,
        meta VARCHAR(255) NOT NULL,
        cover TEXT,
        source TEXT NOT NULL DEFAULT 'user',
        storage TEXT NOT NULL DEFAULT 'external',
        file_name TEXT,
        created_at TIMESTAMPTZ NOT NULL DEFAULT NOW()
      )
    `);
    await client.query('ALTER TABLE content_items ADD COLUMN IF NOT EXISTS file_data BYTEA');
    await client.query('ALTER TABLE content_items ADD COLUMN IF NOT EXISTS file_size INTEGER');
    await client.query('ALTER TABLE content_items ADD COLUMN IF NOT EXISTS owner_id TEXT REFERENCES app_users(id) ON DELETE SET NULL');
    await client.query("ALTER TABLE content_items ADD COLUMN IF NOT EXISTS visibility TEXT NOT NULL DEFAULT 'public' CHECK (visibility IN ('public', 'private'))");
    await client.query('CREATE INDEX IF NOT EXISTS content_items_created_at_idx ON content_items (created_at DESC)');
    await client.query('CREATE INDEX IF NOT EXISTS content_items_owner_id_idx ON content_items (owner_id)');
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
  if (!readyPromise) {
    readyPromise = initDb().catch((error) => { readyPromise = null; throw error; });
  }
  return readyPromise;
}

export async function listContent(): Promise<ContentItem[]> {
  const { rows } = await getPool().query('SELECT * FROM content_items ORDER BY created_at DESC, id ASC');
  return (rows as Row[]).map(mapRow);
}

export async function listVisibleContent(userId: string | null, isAdmin: boolean): Promise<ContentItem[]> {
  const query = isAdmin
    ? 'SELECT * FROM content_items ORDER BY created_at DESC, id ASC'
    : userId
      ? "SELECT * FROM content_items WHERE visibility = 'public' OR owner_id = $1 ORDER BY created_at DESC, id ASC"
      : "SELECT * FROM content_items WHERE visibility = 'public' ORDER BY created_at DESC, id ASC";
  const { rows } = userId && !isAdmin ? await getPool().query(query, [userId]) : await getPool().query(query);
  return (rows as Row[]).map(mapRow);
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

export async function getFileByName(name: string): Promise<{ data: Buffer; fileName: string; size: number; ownerId: string | null; visibility: 'public' | 'private' } | null> {
  const { rows } = await getPool().query(
    'SELECT file_data, file_name, file_size, owner_id, visibility FROM content_items WHERE url = $1',
    [`/api/files/${name}`],
  );
  const row = rows[0] as { file_data: Buffer | null; file_name: string | null; file_size: number | null; owner_id: string | null; visibility: 'public' | 'private' } | undefined;
  if (!row || !row.file_data) return null;
  return { data: row.file_data, fileName: row.file_name ?? name, size: row.file_size ?? row.file_data.length, ownerId: row.owner_id, visibility: row.visibility ?? 'public' };
}
