'use client';

import { useEffect, useMemo, useState } from 'react';
import {
  ArrowLeft,
  BookOpen,
  Check,
  Download,
  ExternalLink,
  Eye,
  Film,
  Folder,
  Gamepad2,
  Link2,
  Menu,
  Microscope,
  Plus,
  Search,
  ShieldCheck,
  UserRound,
  Sparkles,
  X,
} from 'lucide-react';
import AddContentModal from './AddContentModal';
import ContentCard from './ContentCard';
import DetailsModal from './DetailsModal';
import { SEED_CONTENT } from '@/lib/seed';
import type { Category, ContentItem } from '@/lib/types';

type Filter = 'all' | Category;

export default function LibraryApp() {
  const [items, setItems] = useState<ContentItem[]>(SEED_CONTENT);
  const [totalItems, setTotalItems] = useState(SEED_CONTENT.length);
  const [loadingMore, setLoadingMore] = useState(false);
  const [databaseReady, setDatabaseReady] = useState(false);
  const [isAdmin, setIsAdmin] = useState(false);
  const [isUser, setIsUser] = useState(false);
  const [filter, setFilter] = useState<Filter>('all');
  const [search, setSearch] = useState('');
  const [loading, setLoading] = useState(true);
  const [menuOpen, setMenuOpen] = useState(false);
  const [scrolled, setScrolled] = useState(false);
  const [addOpen, setAddOpen] = useState(false);
  const [detailsItem, setDetailsItem] = useState<ContentItem | null>(null);
  const [toast, setToast] = useState('');
  const [viewCounts, setViewCounts] = useState<Record<string, number>>({});

  useEffect(() => {
    fetch('/api/auth/session', { cache: 'no-store' }).then(response => response.json()).then(data => { setIsAdmin(Boolean(data.admin)); setIsUser(Boolean(data.user)); }).catch(() => { setIsAdmin(false); setIsUser(false); });
  }, []);

  useEffect(() => {
    let active = true;
    setLoading(true);
    const timer = window.setTimeout(async () => {
      try {
        const params = new URLSearchParams({ limit: '48', offset: '0' });
        if (filter !== 'all') params.set('category', filter);
        if (search.trim()) params.set('q', search.trim());
        const response = await fetch('/api/content?' + params.toString(), { cache: 'no-store' });
        if (response.ok) {
          const data = await response.json() as { items?: ContentItem[]; total?: number };
          if (active && Array.isArray(data.items)) {
            setItems(data.items);
            setTotalItems(Number(data.total ?? data.items.length));
          }
        }
      } catch {
        // The seed catalog remains available in preview mode.
      } finally {
        if (active) setLoading(false);
      }
    }, search.trim() ? 250 : 0);
    return () => { active = false; window.clearTimeout(timer); };
  }, [filter, search]);

  useEffect(() => {
    let active = true;
    fetch('/api/health', { cache: 'no-store' })
      .then(response => { if (active) setDatabaseReady(response.ok); })
      .catch(() => { if (active) setDatabaseReady(false); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    let active = true;
    fetch('/api/content/views', { cache: 'no-store' })
      .then(response => response.ok ? response.json() : [])
      .then(data => {
        if (active && Array.isArray(data)) {
          setViewCounts(Object.fromEntries(data.map((entry: { contentId: string; views: number }) => [entry.contentId, entry.views])));
        }
      })
      .catch(() => { if (active) setViewCounts({}); });
    return () => { active = false; };
  }, []);

  useEffect(() => {
    const onScroll = () => setScrolled(window.scrollY > 12);
    onScroll();
    window.addEventListener('scroll', onScroll, { passive: true });
    return () => window.removeEventListener('scroll', onScroll);
  }, []);

  useEffect(() => {
    if (!toast) return;
    const timer = window.setTimeout(() => setToast(''), 3500);
    return () => window.clearTimeout(timer);
  }, [toast]);

  const latestItems = useMemo(() => [...items].sort((left, right) => new Date(right.createdAt ?? 0).getTime() - new Date(left.createdAt ?? 0).getTime()).slice(0, 6), [items]);
  const popularItems = useMemo(() => [...items]
    .filter(item => (viewCounts[item.id] ?? 0) > 0)
    .sort((left, right) => (viewCounts[right.id] ?? 0) - (viewCounts[left.id] ?? 0))
    .slice(0, 6), [items, viewCounts]);

  const filteredItems = items;

  async function loadMore() {
    if (loadingMore || items.length >= totalItems) return;
    setLoadingMore(true);
    try {
      const params = new URLSearchParams({ limit: '48', offset: String(items.length) });
      if (filter !== 'all') params.set('category', filter);
      if (search.trim()) params.set('q', search.trim());
      const response = await fetch('/api/content?' + params.toString(), { cache: 'no-store' });
      if (!response.ok) throw new Error('تعذر تحميل المزيد.');
      const data = await response.json() as { items?: ContentItem[]; total?: number };
      if (Array.isArray(data.items)) {
        setItems(current => [...current, ...data.items!]);
        setTotalItems(Number(data.total ?? totalItems));
      }
    } catch {
      setToast('تعذر تحميل المزيد. حاول مرة أخرى.');
    } finally {
      setLoadingMore(false);
    }
  }

  function chooseCategory(category: Filter) {
    setFilter(category);
    setMenuOpen(false);
  }

  function openContent(item: ContentItem) {
    fetch('/api/auth/session', { cache: 'no-store' })
      .then(response => response.json())
      .then(data => {
        if (data.user) {
          fetch('/api/content/views', { method: 'POST', headers: { 'Content-Type': 'application/json' }, body: JSON.stringify({ contentId: item.id }), keepalive: true }).catch(() => undefined);
          window.location.assign(item.url);
        } else {
          const next = encodeURIComponent(item.url);
          window.location.assign(`/login?mode=register&next=${next}`);
        }
      })
      .catch(() => window.location.assign('/login?mode=register'));
  }

  function openAdd() {
    setMenuOpen(false);
    if (isAdmin) setAddOpen(true);
  }

  function handleAdded(item: ContentItem) {
    setItems(current => [item, ...current]);
    setTotalItems(current => current + 1);
    setFilter('all');
    setSearch('');
    setToast('تمت إضافة المحتوى إلى المكتبة بنجاح');
    window.setTimeout(() => document.getElementById('library')?.scrollIntoView({ behavior: 'smooth', block: 'start' }), 100);
  }

  function clearFilters() {
    setSearch('');
    setFilter('all');
  }

  return (
    <>
      <header className={`site-header ${scrolled ? 'scrolled' : ''}`} id="top">
        <div className="container nav-wrap">
          <a className="logo" href="#top" aria-label="رفّ — الرئيسية">
            <span className="logo-mark" aria-hidden="true"><svg viewBox="0 0 40 40"><path d="M10 29V13m7 16V8m7 21V16m7 13V11M7 32h26" /></svg></span>
            <span>رفّ</span>
          </a>
          <nav className="desktop-nav" aria-label="التنقل الرئيسي">
            <a href="#library">المكتبة</a>
            <a href="#library" onClick={() => chooseCategory('movies')}>الأفلام</a>
            <a href="#library" onClick={() => chooseCategory('games')}>الألعاب</a>
            <a href="#library" onClick={() => chooseCategory('stories')}>القصص</a>
            <a href="#library" onClick={() => chooseCategory('research')}>الأبحاث العلمية</a>
          </nav>
          <div className="nav-actions">
            <a className="account-link" href={isUser ? "/account" : "/login"} aria-label={isUser ? "حسابي" : "دخول أو إنشاء حساب"}>
              <UserRound className="icon" aria-hidden="true" />
              <span>{isUser ? 'حسابي' : 'دخول / إنشاء حساب'}</span>
            </a>
            {isAdmin && <button className="btn btn-dark btn-small" type="button" onClick={openAdd}><Plus className="icon" /> أضف محتوى</button>}
          </div>
          <button className="menu-toggle" type="button" aria-label={menuOpen ? 'إغلاق القائمة' : 'فتح القائمة'} aria-expanded={menuOpen} aria-controls="mobile-nav" onClick={() => setMenuOpen(value => !value)}>
            {menuOpen ? <X className="icon" /> : <Menu className="icon" />}
          </button>
        </div>
        <nav className={`mobile-nav ${menuOpen ? 'open' : ''}`} id="mobile-nav" aria-label="التنقل على الجوال">
          <a href="#library" onClick={() => setMenuOpen(false)}>المكتبة</a>
          <a href="#library" onClick={() => chooseCategory('movies')}>الأفلام</a>
          <a href="#library" onClick={() => chooseCategory('games')}>الألعاب</a>
          <a href="#library" onClick={() => chooseCategory('stories')}>القصص</a>
          <a href="#library" onClick={() => chooseCategory('research')}>الأبحاث العلمية</a>
          <a className="mobile-account-link" href={isUser ? "/account" : "/login"}><UserRound className="icon" /> {isUser ? 'حسابي' : 'دخول / إنشاء حساب'}</a>
          {isAdmin && <button className="btn btn-dark" type="button" onClick={openAdd}><Plus className="icon" /> أضف محتوى</button>}
        </nav>
      </header>

      <main>
        <section className="hero">
          <div className="hero-shape shape-one" /><div className="hero-shape shape-two" />
          <div className="container hero-grid">
            <div className="hero-copy reveal">
              <div className="eyebrow-pill"><Sparkles className="icon" /> مكتبتك الشخصية للترفيه</div>
              <h1>أفلام، ألعاب،<br />وقصص وأبحاث <span>في رفّ واحد.</span></h1>
              <p>اكتشف الأفلام والألعاب والقصص والأبحاث العلمية، ونظّمها في مكان واحد سهل الاستخدام.</p>
              <div className="hero-actions">
                <a className="btn btn-primary" href="#library">استكشف المكتبة <ArrowLeft className="icon" /></a>
                {isAdmin && <button className="btn btn-ghost" type="button" onClick={openAdd}><span className="plus-circle"><Plus className="icon" /></span> أضف محتوى جديد</button>}
              </div>
              <div className="hero-assurance">
                <span><Check className="icon" /> تصنيفات واضحة</span>
                <span><Check className="icon" /> بحث فوري</span>
                <span><Check className="icon" /> رفع وروابط</span>
              </div>
            </div>

            <div className="hero-visual reveal reveal-delay" aria-label="معاينة مكتبة رفّ">
              <div className="collage-glow" />
              <article className="hero-feature-card">
                <div className="hero-cover cover-bunny">
                  <span className="cover-chip">فيلم مميّز</span>
                  <Film className="cover-icon" strokeWidth={1.2} />
                  <span className="cover-word">BIG BUCK<br />BUNNY</span>
                  <span className="cover-orbit" />
                </div>
                <div className="hero-feature-info">
                  <div><small>مفتوح المصدر</small><h3>Big Buck Bunny</h3></div>
                  <a href="https://peach.blender.org/" target="_blank" rel="noopener" aria-label="افتح Big Buck Bunny"><ExternalLink className="icon" /></a>
                </div>
              </article>
              <article className="mini-card mini-game"><span className="mini-icon"><Gamepad2 className="icon" /></span><div><small>ألعاب</small><strong>0 A.D.</strong></div><span className="mini-status" /></article>
              <article className="mini-card mini-story"><span className="mini-icon"><BookOpen className="icon" /></span><div><small>قصص</small><strong>Alice in Wonderland</strong></div></article>
              <div className="floating-badge"><ShieldCheck className="icon" /><span>محتوى موثوق<small>مفتوح المصدر للتجربة</small></span></div>
            </div>
          </div>
          <div className="container hero-stats reveal">
            <div><strong>{totalItems}</strong><span>أعمال في المكتبة</span></div>
            <div><strong>4</strong><span>أقسام مميزة</span></div>
            <div><strong>100%</strong><span>تنظيم وسهولة</span></div>
            <p><Folder className="icon" /> كل ما تحتاجه لتبدأ مكتبةك</p>
          </div>
        </section>

        <section className="library-section" id="library">
          <div className="container">
            <div className="section-heading split-heading reveal">
              <div><span className="section-kicker">المكتبة</span><h2>اختر ما يناسب<br /><span>مزاجك.</span></h2></div>
              <p>ابحث، صفِّ حسب النوع، وافتح أي عمل لتعرف تفاصيله قبل التحميل.</p>
            </div>

            <div className="library-toolbar reveal">
              <label className="search-box" htmlFor="search-input"><Search className="icon" /><input id="search-input" type="search" value={search} onChange={event => setSearch(event.target.value)} placeholder="ابحث عن فيلم، لعبة، قصة أو بحث علمي..." autoComplete="off" /></label>
              <div className="filter-chips" role="group" aria-label="تصفية بحسب النوع">
                <button className={filter === 'all' ? 'active' : ''} type="button" aria-pressed={filter === 'all'} onClick={() => setFilter('all')}>الكل</button>
                <button className={filter === 'movies' ? 'active' : ''} type="button" aria-pressed={filter === 'movies'} onClick={() => setFilter('movies')}><Film className="icon" /> أفلام</button>
                <button className={filter === 'games' ? 'active' : ''} type="button" aria-pressed={filter === 'games'} onClick={() => setFilter('games')}><Gamepad2 className="icon" /> ألعاب</button>
                <button className={filter === 'stories' ? 'active' : ''} type="button" aria-pressed={filter === 'stories'} onClick={() => setFilter('stories')}><BookOpen className="icon" /> قصص</button>
                <button className={filter === 'research' ? 'active' : ''} type="button" aria-pressed={filter === 'research'} onClick={() => setFilter('research')}><Microscope className="icon" /> أبحاث علمية</button>
              </div>
            </div>
            <div className="results-bar reveal">
              <p id="results-count" aria-live="polite">{loading ? 'جارٍ تحميل المكتبة...' : `عدد النتائج: ${totalItems}`}</p>
              <span><Sparkles className="icon" /> {databaseReady ? 'قاعدة PostgreSQL متصلة' : 'جارٍ التحقق من القاعدة...'}</span>
            </div>

            {!search.trim() && filter === 'all' && (
              <div className="featured-sections">
                <section className="featured-section" aria-labelledby="latest-heading">
                  <div className="featured-heading"><div><span className="section-kicker">وصل حديثًا</span><h3 id="latest-heading">الأحدث</h3></div><span>آخر الإضافات إلى رفّ</span></div>
                  <div className="featured-grid">{latestItems.map(item => <ContentCard key={`latest-${item.id}`} item={item} onDetails={setDetailsItem} onOpen={openContent} />)}</div>
                </section>
                <section className="featured-section" aria-labelledby="popular-heading">
                  <div className="featured-heading"><div><span className="section-kicker">اختيارات الزوار</span><h3 id="popular-heading">الأكثر مشاهدة</h3></div><span>حسب المشاهدات المسجّلة</span></div>
                  {popularItems.length > 0
                    ? <div className="featured-grid">{popularItems.map(item => <ContentCard key={`popular-${item.id}`} item={item} views={viewCounts[item.id] ?? 0} onDetails={setDetailsItem} onOpen={openContent} />)}</div>
                    : <div className="popular-empty">لسّه ما في مشاهدات كافية لعرض ترتيب الأكثر مشاهدة. ابدأ باستكشاف المكتبة!</div>}
                </section>
              </div>
            )}
            <div className="content-grid" id="content-grid" hidden={!loading && filteredItems.length === 0}>
              {loading ? <div className="loading-state"><span /><span /><span /><span /><span /><span /></div> : filteredItems.map(item => <ContentCard key={item.id} item={item} onDetails={setDetailsItem} onOpen={openContent} />)}
            </div>
            {!loading && filteredItems.length > 0 && items.length < totalItems && (
              <div className="load-more-wrap">
                <button className="btn btn-outline" type="button" onClick={loadMore} disabled={loadingMore}>
                  {loadingMore ? 'جارٍ تحميل المزيد...' : `تحميل المزيد (${items.length} من ${totalItems})`}
                </button>
              </div>
            )}
            {!loading && filteredItems.length === 0 && (
              <div className="empty-state" id="empty-state">
                <span><Search className="icon" /></span><h3>لا توجد نتائج مطابقة</h3><p>جرّب كلمة أخرى أو اختر «الكل» لعرض كل محتويات المكتبة.</p><button className="btn btn-outline" type="button" onClick={clearFilters}>مسح البحث والتصفية</button>
              </div>
            )}
          </div>
        </section>

        <section className="section how-section">
          <div className="container">
            <div className="section-heading centered reveal"><span className="section-kicker">مكتبتك سهلة</span><h2>أضف محتواك<br /><span>في ثلاث خطوات.</span></h2><p>سواء كان لديك رابط خارجي أو ملف على جهازك، رفّ يجهز لك طريقة واضحة للإضافة.</p></div>
            <div className="steps-grid">
              <article className="step-card reveal"><span className="step-number">01</span><span className="step-icon purple"><Plus className="icon" /></span><h3>اختر نوع المحتوى</h3><p>حدّد إن كان فيلمًا أو لعبة أو قصة أو بحثًا علميًا، وأضف عنوانًا ووصفًا واضحًا.</p></article>
              <article className="step-card reveal reveal-delay"><span className="step-number">02</span><span className="step-icon peach"><Link2 className="icon" /></span><h3>أضف رابطًا أو ارفع ملفًا</h3><p>الصق رابطًا خارجيًا، أو ارفع الملف مباشرة من جهازك.</p></article>
              <article className="step-card reveal reveal-delay-2"><span className="step-number">03</span><span className="step-icon teal"><Download className="icon" /></span><h3>شاركه مع غيرك</h3><p>سيظهر المحتوى في المكتبة جاهزًا للبحث والفتح أو التحميل.</p></article>
            </div>
          </div>
        </section>

        <section className="cta-section">
          <div className="container"><div className="cta-card reveal"><div className="cta-decoration deco-one" /><div className="cta-decoration deco-two" /><div className="cta-copy"><span className="cta-kicker">مكتبتك تكبر بمحتواك</span><h2>عندك فيلم، لعبة، قصة<br />أو بحث علمي؟ <span>شاركه.</span></h2><p>أضف المحتوى الذي تملكه أو لديك إذن بنشره، وساعد غيرك يكتشفه.</p></div><div className="cta-action">{isAdmin && <button className="btn btn-lime" type="button" onClick={openAdd}><Plus className="icon" /> أضف محتوى جديد</button>}<span><ShieldCheck className="icon" /> المحتوى المسؤول فقط</span></div></div></div>
        </section>
      </main>

      <footer className="site-footer">
        <div className="container footer-grid">
          <div className="footer-brand"><a className="logo" href="#top"><span className="logo-mark"><svg viewBox="0 0 40 40"><path d="M10 29V13m7 16V8m7 21V16m7 13V11M7 32h26" /></svg></span><span>رفّ</span></a><p>مكتبتك للأفلام والألعاب والقصص والأبحاث العلمية،<br />بتنظيم يريح العين.</p></div>
          <div className="footer-links"><div><strong>المكتبة</strong><a href="#library" onClick={() => chooseCategory('movies')}>الأفلام</a><a href="#library" onClick={() => chooseCategory('games')}>الألعاب</a><a href="#library" onClick={() => chooseCategory('stories')}>القصص</a><a href="#library" onClick={() => chooseCategory('research')}>الأبحاث العلمية</a></div><div><strong>عن رفّ</strong><a href="/about">من نحن</a><a href="/contact">اتصل بنا</a><a href="/privacy">سياسة الخصوصية</a><a href="/terms">شروط الاستخدام</a><a href="/copyright">حقوق النشر والإبلاغ</a>{isAdmin && <button type="button" onClick={openAdd}>أضف محتوى</button>}</div></div>
          <div className="footer-note"><ShieldCheck className="icon" /><p>شارك فقط المحتوى الذي تملكه<br />أو لديك إذن بنشره.</p></div>
        </div>
        <div className="container footer-bottom"><span>© {new Date().getFullYear()} رفّ. جميع الحقوق محفوظة.</span><span>صُنع بعناية لمكتبتك.</span></div>
      </footer>

      {isAdmin && <AddContentModal open={addOpen} onClose={() => setAddOpen(false)} onAdded={handleAdded} />}
      <DetailsModal item={detailsItem} onClose={() => setDetailsItem(null)} onOpen={openContent} />
      <div className={`toast ${toast ? 'show' : ''}`} role="status" aria-live="polite"><span><Check className="icon" /></span><p>{toast}</p></div>
    </>
  );
}
