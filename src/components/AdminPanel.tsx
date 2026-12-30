'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { Category, ContentItem } from '@/lib/types';
import { Archive, BookOpen, Film, Gamepad2, Globe, Microscope } from 'lucide-react';

type AdminUser = {
  id: string; name: string; email: string; status: 'active' | 'blocked';
  created_at: string; last_login_at: string | null; last_activity_at: string | null;
  login_count: number; blocked_at: string | null; blocked_reason: string | null;
  content_count: number;
};
type Activity = {
  id: number; user_id: string | null; actor_type: string; action: string;
  details: Record<string, unknown>; created_at: string; user_name: string | null; user_email: string | null;
};
type Stats = {
  users_total: number; users_active: number; users_blocked: number;
  content_total: number; content_public: number; content_private: number; events_24h: number;
};
const emptyForm = { title: '', category: 'movies' as Category, description: '', url: '', visibility: 'public' as 'public' | 'private' };
const dateText = (value: string | null) => value ? new Date(value).toLocaleString('ar') : '—';
const actionText: Record<string, string> = {
  register: 'إنشاء حساب', login: 'تسجيل دخول', content_created: 'إضافة محتوى',
  content_updated: 'تعديل محتوى', content_deleted: 'حذف محتوى', file_uploaded: 'رفع ملف',
  account_blocked: 'حظر حساب', account_unblocked: 'فك حظر حساب',
};

export default function AdminPanel() {
  const [authenticated, setAuthenticated] = useState(false);
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [items, setItems] = useState<ContentItem[]>([]);
  const [users, setUsers] = useState<AdminUser[]>([]);
  const [activity, setActivity] = useState<Activity[]>([]);
  const [stats, setStats] = useState<Stats | null>(null);
  const [search, setSearch] = useState('');
  const [page, setPage] = useState(1);
  const [totalUsers, setTotalUsers] = useState(0);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);
  const [tab, setTab] = useState<'overview' | 'users' | 'content' | 'activity'>('overview');

  async function loadItems() {
    const response = await fetch('/api/content', { cache: 'no-store' });
    if (!response.ok) throw new Error('تعذر تحميل المنشورات.');
    const data = await response.json() as { items?: ContentItem[] };
    setItems(Array.isArray(data.items) ? data.items : []);
  }
  async function loadUsers(nextPage = page, query = search) {
    const params = new URLSearchParams({ page: String(nextPage), limit: '25', q: query });
    const response = await fetch('/api/admin/users?' + params.toString(), { cache: 'no-store' });
    const data = await response.json();
    if (!response.ok) throw new Error(data.error || 'تعذر تحميل المستخدمين.');
    setUsers(data.users as AdminUser[]);
    setStats(data.stats as Stats);
    setActivity(data.activity as Activity[]);
    setTotalUsers(Number(data.total || 0));
    setPage(nextPage);
  }
  async function loadDashboard() { await Promise.all([loadItems(), loadUsers(1, search)]); }

  useEffect(() => {
    let alive = true;
    fetch('/api/admin/session', { cache: 'no-store' })
      .then(response => response.json())
      .then(async data => {
        if (!alive) return;
        setAuthenticated(Boolean(data.authenticated));
        if (data.authenticated) await loadDashboard();
      })
      .catch(() => setMessage('تعذر التحقق من الجلسة.'))
      .finally(() => { if (alive) setChecking(false); });
    return () => { alive = false; };
  }, []);

  async function login(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'فشل تسجيل الدخول.');
      setAuthenticated(true); setPassword('');
      await loadDashboard();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'تعذر تسجيل الدخول.');
    } finally { setBusy(false); }
  }

  async function submitContent(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/content', {
        method: editingId ? 'PUT' : 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...form, id: editingId }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذر حفظ المنشور.');
      setForm(emptyForm); setEditingId(null);
      await loadItems();
      setMessage(editingId ? 'تم تعديل المنشور.' : 'تمت إضافة المنشور.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'حدث خطأ.');
    } finally { setBusy(false); }
  }

  function editItem(item: ContentItem) {
    setEditingId(item.id);
    setForm({ title: item.title, category: item.category, description: item.description, url: item.storage === 'external' ? item.url : '', visibility: item.visibility ?? 'public' });
    setMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }
  async function deleteItem(item: ContentItem) {
    if (!window.confirm(`هل تريد حذف «${item.title}» نهائياً؟`)) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/content', { method: 'DELETE', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ id: item.id }) });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذر الحذف.');
      setItems(current => current.filter(entry => entry.id !== item.id));
      if (editingId === item.id) { setEditingId(null); setForm(emptyForm); }
      setMessage('تم حذف المنشور.');
      try {
        await loadUsers();
      } catch {
        setMessage('تم حذف المنشور، لكن تعذر تحديث قائمة المستخدمين.');
      }
    } catch (error) { setMessage(error instanceof Error ? error.message : 'حدث خطأ.'); }
    finally { setBusy(false); }
  }
  async function setBlocked(user: AdminUser) {
    const blocked = user.status !== 'blocked';
    const reason = blocked ? (window.prompt('سبب الحظر (اختياري):', 'مخالفة شروط الاستخدام') || '') : '';
    if (blocked && !window.confirm(`تأكيد حظر حساب ${user.email}؟ سيتم منعه من استخدام الحساب فورًا.`)) return;
    if (!blocked && !window.confirm(`فك الحظر عن ${user.email}؟`)) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/admin/users', {
        method: 'PATCH', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ userId: user.id, blocked, reason }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذر تحديث الحساب.');
      await loadUsers();
      setMessage(blocked ? 'تم حظر الحساب.' : 'تم فك الحظر.');
    } catch (error) { setMessage(error instanceof Error ? error.message : 'حدث خطأ.'); }
    finally { setBusy(false); }
  }
  async function importResearchBatch() {
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/admin/import-research', { method: 'POST', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذر استيراد الأبحاث.');
      setMessage(`Crossref: أُضيف ${data.imported} بحث في هذه الدفعة. الإجمالي ${data.importedTotal} من 1000.`);
      await loadItems();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'حدث خطأ أثناء الاستيراد.');
    } finally { setBusy(false); }
  }

  async function importCatalog(source: string, label: string) {
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/admin/import-catalog/' + source, { method: 'POST', cache: 'no-store' });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || `تعذر الاستيراد من ${label}.`);
      setMessage(`${label}: أُضيف ${data.imported ?? 0} عنصرًا. الإجمالي من هذا المصدر: ${data.importedTotal ?? '—'}.`);
      await loadItems();
    } catch (error) {
      setMessage(error instanceof Error ? error.message : `حدث خطأ أثناء الاستيراد من ${label}.`);
    } finally { setBusy(false); }
  }

  async function logout() {
    await fetch('/api/admin/logout', { method: 'POST' });
    setAuthenticated(false); setItems([]); setUsers([]); setActivity([]); setStats(null);
    setForm(emptyForm); setEditingId(null);
  }

  if (checking) return <main className="container section"><p>جارٍ التحقق من الجلسة...</p></main>;
  if (!authenticated) return (
    <main className="container section" style={{ maxWidth: 520 }}>
      <a href="/" className="btn btn-ghost">العودة إلى رفّ</a>
      <h1 style={{ marginTop: 28 }}>دخول الأدمن</h1>
      <p>لوحة الإدارة محمية ومخصصة لمدير الموقع فقط.</p>
      <form onSubmit={login} className="admin-form">
        <label>البريد الإلكتروني<input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" required /></label>
        <label>كلمة المرور<input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required /></label>
        <button className="btn btn-primary btn-full" disabled={busy}>{busy ? 'جارٍ الدخول...' : 'تسجيل الدخول'}</button>
      </form>
      <p role="status">{message}</p>
    </main>
  );

  const tabs = [
    ['overview', 'نظرة عامة'], ['users', 'المستخدمون'], ['content', 'إدارة المحتوى'], ['activity', 'سجل النشاط'],
  ] as const;
  return (
    <main className="container section" style={{ maxWidth: 1120 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div><a href="/" className="btn btn-ghost">عرض الموقع</a><h1 style={{ marginTop: 18 }}>مركز إدارة رفّ</h1><p>تحكم كامل بالمستخدمين والمحتوى ونشاط المنصة.</p></div>
        <button className="btn btn-outline" onClick={logout}>تسجيل الخروج</button>
      </div>
      <nav aria-label="أقسام الإدارة" style={{ display: 'flex', flexWrap: 'wrap', gap: 8, margin: '26px 0' }}>
        {tabs.map(([key, label]) => <button key={key} className={tab === key ? 'btn btn-primary' : 'btn btn-outline'} onClick={() => setTab(key)}>{label}</button>)}
      </nav>
      <p role="status" aria-live="polite">{message}</p>

      {stats && <section style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(145px,1fr))', gap: 12, marginBottom: 26 }}>
        {[
          ['إجمالي المستخدمين', stats.users_total], ['حسابات نشطة', stats.users_active],
          ['حسابات محظورة', stats.users_blocked], ['كل المنشورات', stats.content_total],
          ['منشورات عامة', stats.content_public], ['منشورات خاصة', stats.content_private],
          ['نشاط آخر 24 ساعة', stats.events_24h],
        ].map(([label, value]) => <article key={label} style={{ border: '1px solid var(--line)', borderRadius: 16, padding: 18, background: 'var(--surface)' }}><small style={{ color: 'var(--muted)' }}>{label}</small><strong style={{ display: 'block', fontSize: 28, marginTop: 8 }}>{value}</strong></article>)}
      </section>}

      {(tab === 'overview' || tab === 'users') && <section style={{ marginBottom: 32 }}>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', flexWrap: 'wrap', gap: 12 }}>
          <h2>إدارة المستخدمين</h2>
          <form onSubmit={e => { e.preventDefault(); loadUsers(1, search).catch(err => setMessage(err.message)); }} style={{ display: 'flex', gap: 8 }}>
            <input aria-label="ابحث عن مستخدم" placeholder="الاسم أو البريد الإلكتروني" value={search} onChange={e => setSearch(e.target.value)} style={{ minHeight: 42, border: '1px solid var(--line)', borderRadius: 10, padding: '8px 12px', minWidth: 220 }} />
            <button className="btn btn-outline">بحث</button>
          </form>
        </div>
        <p>يظهر هنا آخر المستخدمين المسجلين. الحظر يلغي صلاحية الحساب مباشرة حتى لو كان المستخدم مسجل الدخول.</p>
        <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
          {users.map(user => <article key={user.id} style={{ border: '1px solid var(--line)', borderRadius: 16, padding: 16, display: 'grid', gridTemplateColumns: 'minmax(0,1fr) auto', gap: 14, alignItems: 'center', background: 'var(--surface)' }}>
            <div style={{ minWidth: 0 }}>
              <strong>{user.name}</strong><p style={{ margin: '4px 0', overflowWrap: 'anywhere' }}>{user.email}</p>
              <small style={{ color: 'var(--muted)' }}>انضم: {dateText(user.created_at)} · آخر دخول: {dateText(user.last_login_at)} · آخر نشاط: {dateText(user.last_activity_at)} · المنشورات: {user.content_count} · مرات الدخول: {user.login_count}</small>
              {user.status === 'blocked' && <p style={{ color: '#b54747', margin: '5px 0 0' }}>محظور — {user.blocked_reason || 'بدون سبب محدد'}</p>}
            </div>
            <button type="button" className={user.status === 'blocked' ? 'btn btn-primary' : 'btn btn-outline'} disabled={busy} onClick={() => setBlocked(user)}>{user.status === 'blocked' ? 'فك الحظر' : 'حظر الحساب'}</button>
          </article>)}
          {users.length === 0 && <p>لا يوجد مستخدمون مطابقون للبحث.</p>}
        </div>
        <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', marginTop: 16 }}>
          <button className="btn btn-outline" disabled={page <= 1 || busy} onClick={() => loadUsers(page - 1).catch(err => setMessage(err.message))}>السابق</button>
          <small>صفحة {page} · {totalUsers} مستخدم</small>
          <button className="btn btn-outline" disabled={page * 25 >= totalUsers || busy} onClick={() => loadUsers(page + 1).catch(err => setMessage(err.message))}>التالي</button>
        </div>
      </section>}

      {(tab === 'overview' || tab === 'activity') && <section style={{ marginBottom: 32 }}>
        <h2>آخر نشاط المستخدمين</h2>
        <div style={{ display: 'grid', gap: 8, marginTop: 14 }}>
          {activity.slice(0, tab === 'overview' ? 8 : 40).map(event => <article key={event.id} style={{ border: '1px solid var(--line)', borderRadius: 12, padding: 13, display: 'flex', justifyContent: 'space-between', gap: 12, flexWrap: 'wrap' }}>
            <div><strong>{actionText[event.action] || event.action}</strong><p style={{ margin: '3px 0' }}>{event.user_name || 'إدارة الموقع'} {event.user_email ? `· ${event.user_email}` : ''}</p></div>
            <small style={{ color: 'var(--muted)' }}>{dateText(event.created_at)}</small>
          </article>)}
          {activity.length === 0 && <p>لا يوجد نشاط مسجل بعد.</p>}
        </div>
      </section>}

      {(tab === 'overview' || tab === 'content') && <section>
        <h2>إدارة كل المنشورات ({items.length} معروضة)</h2>
        <section aria-label="استيراد المحتوى من المصادر الخارجية" style={{ margin: '14px 0 22px', border: '1px solid var(--line)', borderRadius: 16, padding: 16, background: 'var(--surface)' }}>
          <h3 style={{ marginTop: 0 }}>مركز استيراد المحتوى</h3>
          <p><small>استورد بيانات وروابط المحتوى على دفعات. لا يتم نسخ ملفات محمية؛ وتُفحص التراخيص قبل إدراج المواد.</small></p>
          <div style={{ display: 'grid', gridTemplateColumns: 'repeat(auto-fit,minmax(210px,1fr))', gap: 10 }}>
            <button type="button" className="btn btn-outline" disabled={busy} onClick={importResearchBatch} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9, minHeight: 58 }}>
              <Microscope size={20} /> {busy ? 'جارٍ الاستيراد...' : 'الأبحاث · Crossref'}
            </button>
            <button type="button" className="btn btn-outline" disabled={busy} onClick={() => importCatalog('openalex', 'OpenAlex')} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9, minHeight: 58 }}>
              <Globe size={20} /> الأبحاث المفتوحة · OpenAlex
            </button>
            <button type="button" className="btn btn-outline" disabled={busy} onClick={() => importCatalog('gutenberg', 'Project Gutenberg')} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9, minHeight: 58 }}>
              <BookOpen size={20} /> الكتب والقصص · Gutenberg
            </button>
            <button type="button" className="btn btn-outline" disabled={busy} onClick={() => importCatalog('internet-archive', 'Internet Archive')} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9, minHeight: 58 }}>
              <Archive size={20} /> الكتب · Internet Archive
            </button>
            <button type="button" className="btn btn-outline" disabled={busy} onClick={() => importCatalog('tmdb', 'TMDB')} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9, minHeight: 58 }}>
              <Film size={20} /> الأفلام · TMDB
            </button>
            <button type="button" className="btn btn-outline" disabled={busy} onClick={() => importCatalog('rawg', 'RAWG')} style={{ display: 'flex', alignItems: 'center', justifyContent: 'center', gap: 9, minHeight: 58 }}>
              <Gamepad2 size={20} /> الألعاب · RAWG
            </button>
          </div>
          <p style={{ marginBottom: 0 }}><small>OpenAlex وTMDB وRAWG يحتاجون مفاتيح API محفوظة في إعدادات الخادم. قد يتطلب TMDB وRAWG موافقة تجارية قبل الاستخدام عند تحقيق دخل من الموقع.</small></p>
        </section>
        <form onSubmit={submitContent} className="admin-form" style={{ margin: '18px 0' }}>
          <h3>{editingId ? 'تعديل منشور' : 'إضافة منشور جديد'}</h3>
          <label>العنوان<input value={form.title} maxLength={120} onChange={e => setForm({ ...form, title: e.target.value })} required /></label>
          <label>التصنيف<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value as Category })}><option value="movies">أفلام</option><option value="games">ألعاب</option><option value="stories">قصص</option><option value="research">أبحاث علمية</option></select></label>
          <label>الوصف<textarea value={form.description} maxLength={500} rows={3} onChange={e => setForm({ ...form, description: e.target.value })} required /></label>
          <label>خصوصية المنشور<select value={form.visibility} onChange={e => setForm({ ...form, visibility: e.target.value as 'public' | 'private' })}><option value="public">عام — يظهر للجميع</option><option value="private">خاص — للمالك والأدمن فقط</option></select></label>
          <label>الرابط الخارجي<input type="url" dir="ltr" value={form.url} placeholder="https://..." onChange={e => setForm({ ...form, url: e.target.value })} required={!editingId || items.find(item => item.id === editingId)?.storage === 'external'} /></label>
          <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
            <button className="btn btn-primary" disabled={busy}>{busy ? 'جارٍ الحفظ...' : editingId ? 'حفظ التعديلات' : 'إضافة المنشور'}</button>
            {editingId && <button type="button" className="btn btn-outline" onClick={() => { setEditingId(null); setForm(emptyForm); }}>إلغاء التعديل</button>}
          </div>
        </form>
        <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
          {items.map(item => <article key={item.id} style={{ border: '1px solid var(--border, #ddd)', borderRadius: 14, padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div><strong>{item.title}</strong><p>{item.category} · {item.visibility === 'private' ? 'خاص' : 'عام'} · {item.storage === 'local' ? 'ملف مرفوع' : 'رابط خارجي'}</p><small>{item.description}</small></div>
            <div style={{ display: 'flex', gap: 8 }}><button className="btn btn-outline" type="button" onClick={() => editItem(item)}>تعديل</button><button className="btn btn-outline" type="button" disabled={busy} onClick={() => deleteItem(item)}>حذف</button></div>
          </article>)}
        </div>
      </section>}
    </main>
  );
}
