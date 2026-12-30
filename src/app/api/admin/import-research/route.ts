import { ensureReady, getPool } from '@/lib/db';
import { isAdminRequest } from '@/lib/admin-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type CrossrefWork = {
  DOI?: string;
  title?: string[];
  author?: Array<{ given?: string; family?: string }>;
  published?: { 'date-parts'?: number[][] };
  'container-title'?: string[];
  abstract?: string;
};

function cleanText(value: string): string {
  return value.replace(/<[^>]*>/g, ' ').replace(/\s+/g, ' ').trim()
    .replace(/&amp;/g, '&').replace(/&lt;/g, '<').replace(/&gt;/g, '>')
    .replace(/&quot;/g, '"').replace(/&#39;/g, "'");
}

export async function POST() {
  if (!await isAdminRequest()) {
    return Response.json({ error: 'غير مصرح. سجّل الدخول كمدير.' }, { status: 401 });
  }

  try {
    await ensureReady();
    const pool = getPool();
    const countResult = await pool.query(
      "SELECT COUNT(*)::int AS count FROM content_items WHERE category='research' AND source='Crossref'"
    );
    const offset = Number(countResult.rows[0]?.count ?? 0);
    if (offset >= 1000) {
      const total = await pool.query("SELECT COUNT(*)::int AS count FROM content_items WHERE category='research'");
      return Response.json({ done: true, imported: 0, importedTotal: offset, researchTotal: total.rows[0]?.count ?? 0 });
    }

    const response = await fetch(
      'https://api.crossref.org/works?filter=type:journal-article,from-pub-date:2018-01-01&sort=is-referenced-by-count&order=desc&rows=100&offset=' + offset,
      { headers: { 'Accept': 'application/json', 'User-Agent': 'RifDigitalLibrary/1.0 (research metadata import)' }, cache: 'no-store', signal: AbortSignal.timeout(15000) },
    );
    if (!response.ok) throw new Error('تعذر جلب بيانات Crossref (HTTP ' + response.status + ').');
    const payload = await response.json() as { message?: { items?: CrossrefWork[] } };
    const works = payload.message?.items ?? [];
    if (!works.length) {
      return Response.json({ done: true, imported: 0, importedTotal: offset, message: 'لم تُرجع قاعدة البيانات دفعة أخرى.' });
    }

    const client = await pool.connect();
    let inserted = 0;
    try {
      await client.query('BEGIN');
      for (const work of works) {
        const doi = (work.DOI ?? '').trim().toLowerCase();
        const title = cleanText(work.title?.[0] ?? '').slice(0, 120);
        if (!doi || !title) continue;
        const authors = (work.author ?? []).slice(0, 6)
          .map(author => [author.given, author.family].filter(Boolean).join(' ')).filter(Boolean).join(', ');
        const dateParts = work.published?.['date-parts']?.[0] ?? [];
        const year = dateParts[0] ? String(dateParts[0]) : 'غير محدد';
        const journal = cleanText(work['container-title']?.[0] ?? 'مجلة علمية');
        const abstract = cleanText(work.abstract ?? '');
        const description = (abstract || ('بحث علمي منشور في ' + journal + '. رابط الناشر متاح عبر DOI.')).slice(0, 500);
        const meta = ('Crossref · ' + year + (authors ? ' · ' + authors : '')).slice(0, 255);
        const result = await client.query(
          `INSERT INTO content_items
            (id, title, category, description, url, meta, source, storage, visibility)
           VALUES ($1, $2, 'research', $3, $4, $5, 'Crossref', 'external', 'public')
           ON CONFLICT (id) DO NOTHING`,
          ['crossref:' + doi, title, description, 'https://doi.org/' + doi, meta],
        );
        inserted += result.rowCount ?? 0;
      }
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    } finally {
      client.release();
    }

    const totals = await pool.query(
      "SELECT COUNT(*)::int AS total, COUNT(*) FILTER (WHERE source='Crossref')::int AS crossref FROM content_items WHERE category='research'"
    );
    const importedTotal = Number(totals.rows[0]?.crossref ?? 0);
    return Response.json({
      done: importedTotal >= 1000 || works.length < 100,
      imported: inserted,
      importedTotal,
      researchTotal: Number(totals.rows[0]?.total ?? 0),
      nextBatch: importedTotal < 1000,
    });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'فشل استيراد الأبحاث.' }, { status: 502 });
  }
}
