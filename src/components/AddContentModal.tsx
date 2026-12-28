'use client';

import { useEffect, useState, type FormEvent } from 'react';
import { ArrowLeft, Link2, Upload } from 'lucide-react';
import Modal from './Modal';
import { MAX_FILE_SIZE } from '@/lib/constants';
import type { Category, ContentItem } from '@/lib/types';

interface AddContentModalProps {
  open: boolean;
  onClose: () => void;
  onAdded: (item: ContentItem) => void;
}
async function parseResponse(response: Response): Promise<ContentItem> {
  const data = await response.json().catch(() => ({})) as { error?: string };
  if (!response.ok) throw new Error(data.error || 'تعذر إتمام العملية. حاول مرة أخرى.');
  return data as ContentItem;
}
function formatBytes(bytes: number) {
  if (bytes < 1024 * 1024) return `${Math.max(1, Math.round(bytes / 1024))} كيلوبايت`;
  return `${(bytes / (1024 * 1024)).toFixed(1)} ميغابايت`;
}
export default function AddContentModal({ open, onClose, onAdded }: AddContentModalProps) {
  const [mode, setMode] = useState<'link' | 'file'>('link');
  const [title, setTitle] = useState('');
  const [category, setCategory] = useState<Category>('movies');
  const [description, setDescription] = useState('');
  const [url, setUrl] = useState('');
  const [visibility, setVisibility] = useState<'public' | 'private'>('public');
  const [file, setFile] = useState<File | null>(null);
  const [submitting, setSubmitting] = useState(false);
  const [message, setMessage] = useState('');
  const [isError, setIsError] = useState(false);

  useEffect(() => {
    if (open) {
      setMode('link'); setFile(null); setMessage(''); setIsError(false);
      setSubmitting(false); setVisibility('public');
    }
  }, [open]);

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault(); setMessage(''); setIsError(false);
    if (mode === 'file' && !file) { setMessage('اختر ملفًا للرفع.'); setIsError(true); return; }
    if (file && file.size > MAX_FILE_SIZE) { setMessage('حجم الملف كبير. الحد الأقصى 200 ميغابايت.'); setIsError(true); return; }
    setSubmitting(true);
    try {
      let response: Response;
      if (mode === 'link') {
        response = await fetch('/api/content', {
          method: 'POST', headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ title, category, description, url, visibility }),
        });
      } else {
        if (!file) throw new Error('اختر ملفًا للرفع.');
        const formData = new FormData();
        formData.append('title', title); formData.append('category', category);
        formData.append('description', description); formData.append('visibility', visibility);
        formData.append('file', file);
        response = await fetch('/api/upload', { method: 'POST', body: formData });
      }
      const item = await parseResponse(response);
      onAdded(item); onClose(); setTitle(''); setDescription(''); setUrl(''); setFile(null);
    } catch (error) {
      setMessage(error instanceof Error ? error.message : 'تعذر الاتصال بالخادم.'); setIsError(true);
    } finally { setSubmitting(false); }
  }

  return (
    <Modal open={open} onClose={onClose} titleId="add-title" className="add-modal">
      <div className="modal-logo"><svg viewBox="0 0 40 40"><path d="M10 29V13m7 16V8m7 21V16m7 13V11M7 32h26" /></svg></div>
      <span className="section-kicker">وسّع المكتبة</span>
      <h2 id="add-title">أضف محتوى جديد</h2>
      <p className="modal-intro">أضف رابطًا خارجيًا أو ارفع ملفًا من جهازك، واختر من يستطيع رؤيته.</p>
      <form id="add-form" onSubmit={handleSubmit}>
        <div className="form-row">
          <label>عنوان المحتوى<input type="text" value={title} onChange={event => setTitle(event.target.value)} placeholder="مثال: فيلمي القصير" maxLength={120} required /></label>
          <label>النوع<select value={category} onChange={event => setCategory(event.target.value as Category)}><option value="movies">فيلم</option><option value="games">لعبة</option><option value="stories">قصة</option><option value="research">بحث علمي</option></select></label>
        </div>
        <label>وصف مختصر<textarea value={description} onChange={event => setDescription(event.target.value)} rows={3} placeholder="اكتب وصفًا قصيرًا..." maxLength={500} required /></label>
        <label>خصوصية المحتوى
          <select value={visibility} onChange={event => setVisibility(event.target.value as 'public' | 'private')}>
            <option value="public">عام — يظهر للجميع</option>
            <option value="private">خاص — يظهر لي وللأدمن فقط</option>
          </select>
        </label>
        <div className="add-tabs" role="tablist" aria-label="طريقة الإضافة">
          <button className={mode === 'link' ? 'active' : ''} type="button" role="tab" aria-selected={mode === 'link'} onClick={() => setMode('link')}><Link2 className="icon" /> رابط خارجي</button>
          <button className={mode === 'file' ? 'active' : ''} type="button" role="tab" aria-selected={mode === 'file'} onClick={() => setMode('file')}><Upload className="icon" /> رفع ملف</button>
        </div>
        {mode === 'link' ? (
          <div id="link-fields"><label>رابط المحتوى<input type="url" value={url} onChange={event => setUrl(event.target.value)} placeholder="https://example.com" dir="ltr" required /></label></div>
        ) : (
          <div id="file-fields">
            <label className={`file-drop ${file ? 'has-file' : ''}`} htmlFor="content-file">
              <span><Upload className="icon" /></span><strong>اختر ملفًا من جهازك</strong>
              <small>{file ? `${file.name} · ${formatBytes(file.size)}` : 'الحد الأقصى 200 ميغابايت'}</small>
              <input id="content-file" type="file" onChange={event => setFile(event.target.files?.[0] || null)} />
            </label>
          </div>
        )}
        <p className={`form-message ${isError ? 'error' : ''}`} id="add-message" aria-live="polite">{message || (submitting ? 'جارٍ الإضافة... لا تغلق النافذة.' : '')}</p>
        <button className="btn btn-primary btn-full" type="submit" disabled={submitting}>
          {submitting ? 'جارٍ المعالجة...' : 'أضف إلى المكتبة'} {!submitting && <ArrowLeft className="icon" />}
        </button>
      </form>
      <p className="modal-terms">أضف فقط المحتوى الذي تملكه أو لديك إذن صريح بنشره.</p>
    </Modal>
  );
}
