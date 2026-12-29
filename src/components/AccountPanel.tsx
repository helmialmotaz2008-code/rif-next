'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { Plus, Lock, Globe, Trash2, LogOut } from 'lucide-react';
import AddContentModal from './AddContentModal';
import type { ContentItem } from '@/lib/types';

type User = { id: string; name: string; email: string };
export default function AccountPanel() {
  const [user, setUser] = useState<User | null>(null);
  const [checking, setChecking] = useState(true);
  const [registerMode, setRegisterMode] = useState(false);
  const [name, setName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [items, setItems] = useState<ContentItem[]>([]);
  const [addOpen, setAddOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [message, setMessage] = useState('');

  useEffect(() => {
    const params = new URLSearchParams(window.location.search);
    if (params.get('mode') === 'register') setRegisterMode(true);
    let active = true;
    fetch('/api/auth/session', { cache: 'no-store' }).then(r => r.json()).then(async data => {
      if (!active) return;
      if (data.user) {
        setUser(data.user);
        const response = await fetch('/api/content', { cache: 'no-store' });
        if (response.ok) {
          const all = await response.json() as ContentItem[];
          if (active) setItems(all.filter(item => item.ownerId === data.user.id));
        }
      }
    }).catch(() => setMessage('تعذر الاتصال بالخادم.')).finally(() => { if (active) setChecking(false); });
    return () => { active = false; };
  }, []);

  async function submit(event: FormEvent) {
    event.preventDefault(); setBusy(true); setMessage('');
    try {
      const response = await fetch(registerMode ? '/api/auth/register' : '/api/auth/login', {
        method: 'POST', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ name, email, password }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذر إتمام العملية.');
      setUser(data.user); setPassword('');
      const next = new URLSearchParams(window.location.search).get('next');
      if (next) {
        try {
          const destination = new URL(next, window.location.origin);
          if (destination.protocol === 'http:' || destination.protocol === 'https:') {
            window.location.assign(destination.toString());
            return;
          }
        } catch { /* Ignore an invalid return destination. */ }
      }
      const contentResponse = await fetch('/api/content', { cache: 'no-store' });
      if (contentResponse.ok) {
        const all = await contentResponse.json() as ContentItem[];
        setItems(all.filter(item => item.ownerId === data.user.id));
      }
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'حدث خطأ.');
    } finally { setBusy(false); }
  }
  async function changeVisibility(item: ContentItem) {
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/content', {
        method: 'PUT', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ ...item, visibility: item.visibility === 'private' ? 'public' : 'private' }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذر تغيير الخصوصية.');
      setItems(current => current.map(entry => entry.id === item.id ? data : entry));
    } catch (error) { setMessage(error instanceof Error ? error.message : 'حدث خطأ.'); }
    finally { setBusy(false); }
  }
  async function deleteItem(item: ContentItem) {
    if (!window.confirm(`حذف «${item.title}» نهائيًا؟`)) return;
    setBusy(true); setMessage('');
    try {
      const response = await fetch('/api/content', {
        method: 'DELETE', headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({ id: item.id }),
      });
      const data = await response.json();
      if (!response.ok) throw new Error(data.error || 'تعذر الحذف.');
      setItems(current => current.filter(entry => entry.id !== item.id));
    } catch (error) { setMessage(error instanceof Error ? error.message : 'حدث خطأ.'); }
    finally { setBusy(false); }
  }
  async function logout() {
    await fetch('/api/auth/logout', { method: 'POST' });
    setUser(null); setItems([]); setMessage('تم تسجيل الخروج.');
  }

  if (checking) return <main className="container section"><p>جارٍ التحقق من الحساب...</p></main>;
  if (!user) return (
    <main className="container section" style={{ maxWidth: 540 }}>
      <a href="/" className="btn btn-ghost">العودة إلى رفّ</a>
      <h1 style={{ marginTop: 24 }}>{registerMode ? 'إنشاء حساب جديد' : 'تسجيل الدخول'}</h1>
      <p>أنشئ حسابًا لتضيف محتواك وتتحكم بمن يستطيع رؤيته.</p>
      <form className="admin-form" onSubmit={submit}>
        {registerMode && <label>الاسم<input value={name} onChange={e => setName(e.target.value)} minLength={2} maxLength={80} required /></label>}
        <label>البريد الإلكتروني<input type="email" value={email} onChange={e => setEmail(e.target.value)} autoComplete="email" required /></label>
        <label>كلمة المرور<input type="password" value={password} onChange={e => setPassword(e.target.value)} minLength={registerMode ? 8 : 1} maxLength={128} autoComplete={registerMode ? 'new-password' : 'current-password'} required /></label>
        <button className="btn btn-primary btn-full" disabled={busy}>{busy ? 'جارٍ المعالجة...' : registerMode ? 'إنشاء الحساب' : 'دخول'}</button>
      </form>
      <p role="status">{message}</p>
      <button className="btn btn-ghost" type="button" onClick={() => { setRegisterMode(v => !v); setMessage(''); }}>
        {registerMode ? 'لديك حساب؟ سجّل الدخول' : 'ليس لديك حساب؟ أنشئ حسابًا'}
      </button>
    </main>
  );

  return (
    <main className="container section" style={{ maxWidth: 980 }}>
      <div style={{ display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
        <div><a href="/" className="btn btn-ghost">العودة إلى المكتبة</a><h1 style={{ marginTop: 20 }}>مرحبًا، {user.name}</h1><p>{user.email}</p></div>
        <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
          <button className="btn btn-primary" onClick={() => setAddOpen(true)}><Plus className="icon" /> أضف محتوى</button>
          <button className="btn btn-outline" onClick={logout}><LogOut className="icon" /> خروج</button>
        </div>
      </div>
      <h2 style={{ marginTop: 32 }}>محتواي ({items.length})</h2>
      <p>المحتوى الخاص لا يراه غيرك والأدمن. يمكنك تحويله إلى عام أو خاص في أي وقت.</p>
      <p role="status">{message}</p>
      <div style={{ display: 'grid', gap: 12, marginTop: 18 }}>
        {items.map(item => (
          <article key={item.id} style={{ border: '1px solid var(--border, #ddd)', borderRadius: 14, padding: 16, display: 'flex', justifyContent: 'space-between', alignItems: 'center', gap: 16, flexWrap: 'wrap' }}>
            <div><strong>{item.title}</strong><p>{item.category} · {item.visibility === 'private' ? 'خاص' : 'عام'}</p><small>{item.description}</small></div>
            <div style={{ display: 'flex', gap: 8, flexWrap: 'wrap' }}>
              <button className="btn btn-outline" type="button" disabled={busy} onClick={() => changeVisibility(item)}>
                {item.visibility === 'private' ? <><Globe className="icon" /> جعله عامًا</> : <><Lock className="icon" /> جعله خاصًا</>}
              </button>
              <button className="btn btn-outline" type="button" disabled={busy} onClick={() => deleteItem(item)}><Trash2 className="icon" /> حذف</button>
            </div>
          </article>
        ))}
        {items.length === 0 && <p>لم تضف أي محتوى بعد. اضغط «أضف محتوى» للبدء.</p>}
      </div>
      <AddContentModal open={addOpen} onClose={() => setAddOpen(false)} onAdded={item => setItems(current => [item, ...current])} />
    </main>
  );
}
