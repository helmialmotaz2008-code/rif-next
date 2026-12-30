import { ensureReady, getPool } from '@/lib/db';
import { isAdminRequest } from '@/lib/admin-auth';

export const runtime = 'nodejs';
export const dynamic = 'force-dynamic';

type ImportRow = { id: string; title: string; description: string; url: string; meta: string; cover?: string | null };
function clean(value: unknown, max = 500): string {
  return String(value ?? '').replace(/<[^>]*>/g, ' ').replace(/&amp;/g, '&')
    .replace(/&lt;/g, '<').replace(/&gt;/g, '>').replace(/&quot;/g, '"')
    .replace(/&#39;/g, "'").replace(/\s+/g, ' ').trim().slice(0, max);
}
async function insertRows(source: string, category: string, rows: ImportRow[]) {
  if (!rows.length) return 0;
  const pool = getPool();
  const result = await pool.query(
    `INSERT INTO content_items (id,title,category,description,url,meta,cover,source,storage,visibility)
     SELECT x.id,x.title,$2,x.description,x.url,x.meta,x.cover,$3,'external','public'
     FROM jsonb_to_recordset($1::jsonb) AS x(id text,title text,description text,url text,meta text,cover text)
     ON CONFLICT (id) DO NOTHING RETURNING id`,
    [JSON.stringify(rows), category, source],
  );
  return result.rowCount ?? 0;
}
async function sourceCount(source: string) {
  const result = await getPool().query('SELECT COUNT(*)::int AS count FROM content_items WHERE source=$1', [source]);
  return Number(result.rows[0]?.count ?? 0);
}
function jsonHeaders() {
  return { headers: { Accept: 'application/json', 'User-Agent': 'RifDigitalLibrary/1.0 (metadata catalog import)' }, cache: 'no-store' as RequestCache, signal: AbortSignal.timeout(18000) };
}

export async function POST(_request: Request, context: { params: Promise<{ source: string }> }) {
  if (!await isAdminRequest()) return Response.json({ error: 'غير مصرح. سجّل الدخول كمدير.' }, { status: 401 });
  try {
    await ensureReady();
    const { source } = await context.params;
    const pool = getPool();
    let rows: ImportRow[] = [];
    let category = 'stories';
    let done = false;
    let sourceLabel = source;\n    let openAlexNextCursor: string | null | undefined;

    if (source === 'gutenberg') {
      sourceLabel = 'Project Gutenberg';
      const page = Math.floor((await sourceCount(sourceLabel)) / 32) + 1;
      const response = await fetch('https://gutendex.com/books/?topic=fiction&languages=en&page=' + page, jsonHeaders());
      if (!response.ok) throw new Error('تعذر الاتصال بـ Project Gutenberg.');
      const data = await response.json() as { next?: string | null; results?: Array<{ id: number; title: string; authors?: Array<{ name: string }>; subjects?: string[]; formats?: Record<string,string>; download_count?: number }> };
      rows = (data.results ?? []).map(book => {
        const authors = (book.authors ?? []).slice(0, 4).map(a => a.name).join('، ');
        const url = book.formats?.['text/html'] || book.formats?.['application/epub+zip'] || 'https://www.gutenberg.org/ebooks/' + book.id;
        return { id: 'gutenberg:' + book.id, title: clean(book.title, 120), description: clean((book.subjects ?? []).slice(0, 4).join('، ') || 'كتاب أدبي من مشروع غوتنبرغ.', 500), url, meta: ('Project Gutenberg' + (authors ? ' · ' + authors : '')).slice(0,255) };
      }).filter(item => item.title);
      category = 'stories'; done = !data.next;
    } else if (source === 'internet-archive') {
      sourceLabel = 'Internet Archive';
      const page = Math.floor((await sourceCount(sourceLabel)) / 50) + 1;
      const params = new URLSearchParams({
        q: 'mediatype:texts AND licenseurl:http*publicdomain*',
        fl: 'identifier,title,creator,description,year,licenseurl,language',
        rows: '50', page: String(page), output: 'json',
      });
      const response = await fetch('https://archive.org/advancedsearch.php?' + params.toString(), jsonHeaders());
      if (!response.ok) throw new Error('تعذر الاتصال بـ Internet Archive.');
      const data = await response.json() as { response?: { numFound?: number; docs?: Array<{ identifier: string; title?: string; creator?: string | string[]; description?: string; year?: string; licenseurl?: string; language?: string | string[] }> } };
      const docs = data.response?.docs ?? [];
      rows = docs.map(book => {
        const creator = Array.isArray(book.creator) ? book.creator.slice(0,3).join('، ') : book.creator ?? '';
        return { id: 'internet-archive:' + book.identifier, title: clean(book.title,120), description: clean(book.description || 'كتاب رقمي مصنف ضمن المواد ذات ترخيص الملكية العامة في Internet Archive.'), url: 'https://archive.org/details/' + encodeURIComponent(book.identifier), meta: ('Internet Archive · ' + (book.year || '') + (creator ? ' · ' + creator : '')).slice(0,255) };
      }).filter(item => item.title && item.url);
      const total = Number(data.response?.numFound ?? 0);
      done = page * 50 >= total || docs.length === 0;
      category = 'stories';
    } else if (source === 'openalex') {
      sourceLabel = 'OpenAlex';
      const apiKey = process.env.OPENALEX_API_KEY;
      if (!apiKey) return Response.json({ error: 'يلزم إضافة مفتاح OpenAlex المجاني إلى متغير OPENALEX_API_KEY في إعدادات Vercel قبل الاستيراد.' }, { status: 400 });
      await pool.query(`CREATE TABLE IF NOT EXISTS rif_import_state (source TEXT PRIMARY KEY, cursor TEXT NOT NULL, updated_at TIMESTAMPTZ NOT NULL DEFAULT NOW())`);
      const state = await pool.query('SELECT cursor FROM rif_import_state WHERE source=$1', [sourceLabel]);
      const cursor = String(state.rows[0]?.cursor ?? '*');
      const params = new URLSearchParams({
        filter: 'is_oa:true,from_publication_date:2018-01-01,type:article',
        'per-page': '100', cursor, sort: 'cited_by_count:desc',
        select: 'id,display_name,publication_year,doi,authorships,primary_location,best_oa_location,open_access',
        api_key: apiKey,
      });
      const response = await fetch('https://api.openalex.org/works?' + params.toString(), jsonHeaders());
      if (!response.ok) throw new Error('تعذر الاتصال بـ OpenAlex (HTTP ' + response.status + ').');
      const data = await response.json() as { meta?: { next_cursor?: string | null }; results?: Array<{ id: string; display_name?: string; publication_year?: number; doi?: string | null; authorships?: Array<{ author?: { display_name?: string } }>; primary_location?: { source?: { display_name?: string } }; best_oa_location?: { landing_page_url?: string; pdf_url?: string }; open_access?: { is_oa?: boolean } }> };
      rows = (data.results ?? []).filter(work => work.open_access?.is_oa).map(work => {
        const authors = (work.authorships ?? []).slice(0,5).map(a => a.author?.display_name).filter(Boolean).join('، ');
        const journal = work.primary_location?.source?.display_name || 'مصدر علمي';
        const url = work.best_oa_location?.landing_page_url || work.best_oa_location?.pdf_url || work.doi || work.id;
        return { id: 'openalex:' + work.id.split('/').pop(), title: clean(work.display_name,120), description: clean('بحث متاح بنظام الوصول المفتوح. ' + journal + (authors ? ' · ' + authors : '')), url, meta: ('OpenAlex · ' + (work.publication_year || '') + ' · ' + journal).slice(0,255) };
      }).filter(item => item.title && item.url);
      openAlexNextCursor = data.meta?.next_cursor;
      if (!openAlexNextCursor) done = true;
      category = 'research';
    } else if (source === 'tmdb') {
      sourceLabel = 'TMDB';
      const apiKey = process.env.TMDB_API_KEY;
      if (!apiKey) return Response.json({ error: 'يلزم إضافة TMDB_API_KEY بعد الحصول على مفتاح API والموافقة المناسبة للاستخدام.' }, { status: 400 });
      const page = Math.floor((await sourceCount(sourceLabel)) / 20) + 1;
      const params = new URLSearchParams({ api_key: apiKey, language: 'ar', page: String(page) });
      const response = await fetch('https://api.themoviedb.org/3/movie/popular?' + params.toString(), jsonHeaders());
      if (!response.ok) throw new Error('تعذر الاتصال بـ TMDB (HTTP ' + response.status + ').');
      const data = await response.json() as { total_pages?: number; results?: Array<{ id: number; title?: string; overview?: string; release_date?: string; poster_path?: string | null }> };
      rows = (data.results ?? []).map(movie => ({ id: 'tmdb:' + movie.id, title: clean(movie.title,120), description: clean(movie.overview || 'بيانات فيلم من TMDB.'), url: 'https://www.themoviedb.org/movie/' + movie.id, meta: ('TMDB · ' + (movie.release_date || '')).slice(0,255), cover: movie.poster_path ? 'https://image.tmdb.org/t/p/w500' + movie.poster_path : null })).filter(item => item.title);
      done = page >= Number(data.total_pages ?? page); category = 'movies';
    } else if (source === 'rawg') {
      sourceLabel = 'RAWG';
      const apiKey = process.env.RAWG_API_KEY;
      if (!apiKey) return Response.json({ error: 'يلزم إضافة RAWG_API_KEY بعد الحصول على مفتاح API والموافقة المناسبة للاستخدام.' }, { status: 400 });
      const page = Math.floor((await sourceCount(sourceLabel)) / 40) + 1;
      const params = new URLSearchParams({ key: apiKey, page_size: '40', page: String(page), ordering: '-rating' });
      const response = await fetch('https://api.rawg.io/api/games?' + params.toString(), jsonHeaders());
      if (!response.ok) throw new Error('تعذر الاتصال بـ RAWG (HTTP ' + response.status + ').');
      const data = await response.json() as { next?: string | null; results?: Array<{ id: number; name?: string; released?: string; rating?: number; background_image?: string | null; description_raw?: string }> };
      rows = (data.results ?? []).map(game => ({ id: 'rawg:' + game.id, title: clean(game.name,120), description: clean(game.description_raw || 'بيانات لعبة من RAWG.'), url: 'https://rawg.io/games/' + game.id, meta: ('RAWG · ' + (game.released || '') + (game.rating ? ' · التقييم ' + game.rating : '')).slice(0,255), cover: game.background_image || null })).filter(item => item.title);
      done = !data.next; category = 'games';
    } else {
      return Response.json({ error: 'مصدر الاستيراد غير معروف.' }, { status: 404 });
    }

    const imported = await insertRows(sourceLabel, category, rows);
    if (source === 'openalex' && openAlexNextCursor) {
      await pool.query('INSERT INTO rif_import_state(source,cursor) VALUES($1,$2) ON CONFLICT(source) DO UPDATE SET cursor=EXCLUDED.cursor,updated_at=NOW()', [sourceLabel, openAlexNextCursor]);
    }
    const importedTotal = await sourceCount(sourceLabel);
    return Response.json({ source: sourceLabel, imported, importedTotal, done, batchSize: rows.length });
  } catch (error) {
    return Response.json({ error: error instanceof Error ? error.message : 'فشل الاستيراد.' }, { status: 502 });
  }
}
