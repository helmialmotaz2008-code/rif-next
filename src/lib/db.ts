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
  id: string;
  title: string;
  category: string;
  description: string;
  url: string;
  meta: string;
  cover: string | null;
  source: string;
  storage: string;
  file_name: string | null;
  created_at: string;
  file_data?: Buffer | null;
  file_size?: number | null;
};

function mapRow(row: Row): ContentItem {
  return {
    id: row.id,
    title: row.title,
    category: row.category as ContentItem['category'],
    description: row.description,
    url: row.url,
    meta: row.meta,
    cover: row.cover ?? undefined,
    source: row.source as ContentItem['source'],
    storage: row.storage as ContentItem['storage'],
    fileName: row.file_name ?? undefined,
    createdAt: row.created_at,
  };
}

export async function initDb(): Promise<void> {
  const client = await getPool().connect();
  try {
    await client.query('BEGIN');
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
    await client.query('CREATE INDEX IF NOT EXISTS content_items_created_at_idx ON content_items (created_at DESC)');
    const { rows } = await client.query('SELECT COUNT(*)::int AS count FROM content_items');
    if (rows[0].count === 0) {
      for (let index = 0; index < seedContent.length; index += 1) {
        const item = seedContent[index] as ContentItem;
        await client.query(
          `INSERT INTO content_items
            (id, title, category, description, url, meta, cover, source, storage, created_at)
           VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
           ON CONFLICT (id) DO NOTHING`,
          [
            item.id,
            item.title,
            item.category,
            item.description,
            item.url,
            item.meta,
            item.cover ?? null,
            item.source,
            item.storage ?? 'external',
            new Date(Date.now() - index * 1000),
          ],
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
    readyPromise = initDb().catch((error) => {
      readyPromise = null;
      throw error;
    });
  }
  return readyPromise;
}

export async function listContent(): Promise<ContentItem[]> {
  const { rows } = await getPool().query('SELECT * FROM content_items ORDER BY created_at DESC, id ASC');
  return (rows as Row[]).map(mapRow);
}

interface InsertInput {
  id: string;
  title: string;
  category: string;
  description: string;
  url: string;
  meta: string;
  cover?: string | null;
  source?: string;
  storage?: string;
  fileName?: string | null;
  fileData?: Buffer | null;
  fileSize?: number | null;
}

export async function insertContent(item: InsertInput): Promise<ContentItem> {
  const { rows } = await getPool().query(
    `INSERT INTO content_items
      (id, title, category, description, url, meta, cover, source, storage, file_name, file_data, file_size)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10, $11, $12)
     RETURNING *`,
    [
      item.id,
      item.title,
      item.category,
      item.description,
      item.url,
      item.meta,
      item.cover ?? null,
      item.source ?? 'user',
      item.storage ?? 'external',
      item.fileName ?? null,
      item.fileData ?? null,
      item.fileSize ?? null,
    ],
  );
  return mapRow(rows[0] as Row);
}

export async function getFileByName(name: string): Promise<{ data: Buffer; fileName: string; size: number } | null> {
  const { rows } = await getPool().query(
    'SELECT file_data, file_name, file_size FROM content_items WHERE url = $1',
    [`/api/files/${name}`],
  );
  const row = rows[0] as { file_data: Buffer | null; file_name: string | null; file_size: number | null } | undefined;
  if (!row || !row.file_data) return null;
  return { data: row.file_data, fileName: row.file_name ?? name, size: row.file_size ?? row.file_data.length };
}
