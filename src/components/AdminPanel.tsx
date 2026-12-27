'use client';

import { useEffect, useState, type FormEvent } from 'react';
import type { Category, ContentItem } from '@/lib/types';

const emptyForm = { title: '', category: 'movies' as Category, description: '', url: '' };

export default function AdminPanel() {
  const [authenticated, setAuthenticated] = useState(false);
  const [checking, setChecking] = useState(true);
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [items, setItems] = useState<ContentItem[]>([]);
  const [form, setForm] = useState(emptyForm);
  const [editingId, setEditingId] = useState<string | null>(null);
  const [message, setMessage] = useState('');
  const [busy, setBusy] = useState(false);

  async function loadItems() {
    const response = await fetch('/api/content', { cache: 'no-store' });
    if (!response.ok) throw new Error('تعذر تحميل المنشورات.');
    setItems(await response.json() as ContentItem[]);
  }

  useEffect(() => {
    let alive = true;
    fetch('/api/admin/session', { cache: 'no-store' })
      .then(response => response.json())
      .then(async data => {
        if (!alive) return;
        setAuthenticated(Boolean(data.authenticated));
        if (data.authenticated) await loadItems();
      })
      .catch(() => setMessage('تعذر التحقق من الجلسة.'))
      .finally(() => { if (alive) setChecking(false); });
    return () => { alive = false; };
  }, []);

  async function login(event: FormEvent) {
    event.preventDefault();
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/admin/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ email, password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'فشل تسجيل الدخول.');
      setAuthenticated(true); setPassword('');
      await loadItems();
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
    setForm({ title: item.title, category: item.category, description: item.description, url: item.storage === 'external' ? item.url : '' });
    setMessage('');
    window.scrollTo({ top: 0, behavior: 'smooth' });
  }

  async function deleteItem(item: ContentItem) {
    if (!window.confirm(`هل تريد حذف «${item.title}» نهائياً؟`)) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/content', {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذر الحذف.');
      setItems(current => current.filter(entry => entry.id !== item.id));
      if (editingId === item.id) { setEditingId(null); setForm(emptyForm); }
      setMessage('تم حذف المنشور.');
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'حدث خطأ.');
    } finally { setBusy(false); }
  }

  async function logout() {
    await fetch('/api/admin/logout', { method: 'POST' });
    setAuthenticated(false); setItems([]); setForm(emptyForm); setEditingId(null);
  }

  if (checking) return <main className="container section"><p>جارٍ التحقق من الجلسة...</p></main>;

  if (!authenticated) return (
    <main className="container section" style={{ maxWidth: 520 }}>
      <a href="/" className="btn btn-ghost">العودة إلى رفّ</a>
      <h1 style={{ marginTop: 28 }}>دخول الأدمن</h1>
      <p>هذه الصفحة مخصصة لإدارة محتوى مكتبة رفّ.</p>
      <form onSubmit={login} className="admin-form">
        <label>البريد الإلكتروني<input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="username" required /></label>
        <label>كلمة المرور<input type="password" value={password} onChange={e => setPassword(e.target.value)} autoComplete="current-password" required /></label>
        <button className="btn btn-primary btn-full" disabled={busy}>{busy ? 'جارٍ الدخول...' : 'تسجيل الدخول'}</button>
      </form>
      <p role="status">{message}</p>
    </main>
  );

  return (
    <main className="container section" style={{ maxWidth: 980 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div><a href="/" className="btn btn-ghost">عرض الموقع</a><h1 style={{ marginTop: 18 }}>لوحة تحكم رفّ</h1><p>إدارة المنشورات: إضافة وتعديل وحذف.</p></div>
        <button className="btn btn-outline" onClick={logout}>تسجيل الخروج</button>
      </div>
      <form onSubmit={submitContent} className="admin-form" style={{ margin: '28px 0' }}>
        <h2>{editingId ? 'تعديل منشور' : 'إضافة منشور جديد'}</h2>
        <label>العنوان<input value={form.title} maxLength={120} onChange={e => setForm({ ...form, title: e.target.value })} required /></label>
        <label>التصنيف<select value={form.category} onChange={e => setForm({ ...form, category: e.target.value as Category })}><option value="movies">أفلام</option><option value="games">ألعاب</option><option value="stories">قصص</option></select></label>
        <label>الوصف<textarea value={form.description} maxLength={500} rows={3} onChange={e => setForm({ ...form, description: e.target.value })} required /></label>
        <label>الرابط الخارجي<input type="url" dir="ltr" value={form.url} placeholder="https://..." onChange={e => setForm({ ...form, url: e.target.value })} required={!editingId || items.find(item => item.id === editingId)?.storage === 'external'} /></label>
        <div style={{ display: 'flex', gap: 10, flexWrap: 'wrap' }}>
          <button className="btn btn-primary" disabled={busy}>{busy ? 'جارٍ الحفظ...' : editingId ? 'حفظ التعديلات' : 'إضافة المنشور'}</button>
          {editingId && <button type="button" className="btn btn-outline" onClick={() => { setEditingId(null); setForm(emptyForm); }}>إلغاء التعديل</button>}
        </div>
        <p role="status">{message}</p>
      </form>
      <h2>المنشورات ({items.length})</h2>
      <div style={{ display: 'grid', gap: 12, marginTop: 16 }}>
        {items.map(item => <article key={item.id} style={{ border: '1px solid var(--border, #ddd)', borderRadius: 14, padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
          <div><strong>{item.title}</strong><p>{item.category} · {item.storage === 'local' ? 'ملف مرفوع' : 'رابط خارجي'}</p><small>{item.description}</small></div>
          <div style={{ display: 'flex', gap: 8 }}><button className="btn btn-outline" type="button" onClick={() => editItem(item)}>تعديل</button><button className="btn btn-outline" type="button" disabled={busy} onClick={() => deleteItem(item)}>حذف</button></div>
        </article>)}
      </div>
    </main>
  );
}
