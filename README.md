# رفّ — Riff

موقع عربي متجاوب مبني بـ **Next.js 16 + React 19**، مع واجهات API داخلية (Route Handlers)
وقاعدة **PostgreSQL** (مُهيّأة للعمل مع **Neon**).

المشروع مُصمَّم ليُنشَر على **Vercel** و**Render** في آنٍ واحد باستخدام نفس الكود:
خادم Next.js الموحّد (بدون خادم Express مخصّص)، مع تخزين الملفات المرفوعة داخل
قاعدة PostgreSQL كـ `BYTEA`.

## البنية

- `src/app` — واجهة Next.js (App Router) وإعدادات التخطيط.
- `src/components` — مكوّنات الواجهة التفاعلية (React).
- `src/lib/db.ts` — اتصال PostgreSQL (`pg`)، إنشاء الجدول، البذور الأولية، ومنطق التخزين.
- `src/app/api/*` — واجهات API:
  - `GET /api/health` — فحص الخادم/القاعدة.
  - `GET /api/content` — قائمة المحتوى.
  - `POST /api/content` — إضافة رابط خارجي (JSON).
  - `POST /api/upload` — رفع ملف (multipart) يُحفظ في القاعدة.
  - `GET /api/files/[name]` — تنزيل ملف مرفوع.
- `public/fonts` — خطوط Alexandria.
- `render.yaml` — مواصفات نشر Render (Blueprint).

## التشغيل محليًا

1. ثبّت Node 22.
2. أنشئ قاعدة بيانات PostgreSQL (محليًا أو على Neon).
3. انسخ `.env.example` إلى `.env` وعدّل `DATABASE_URL`:

```bash
cp .env.example .env
```

4. ثبّت وشغّل:

```bash
npm install
npm run dev
```

افتح `http://localhost:3000`. الخادم ينشئ جدول `content_items` ويضيف المحتوى
التجريبي تلقائيًا عند أول اتصال.

لنسخة الإنتاج محليًا:

```bash
npm run build
npm start
```

## النشر على Vercel

1. اربط المستودع بـ Vercel (استيراد من GitHub).
2. الإعدادات التلقائية: `framework = nextjs`، أمر البناء `next build`، أمر التشغيل `next start`.
3. أضف متغيّرات البيئة:
   - `DATABASE_URL` — سلسلة اتصال Neon (مع `?sslmode=require`).
   - `DATABASE_SSL=true`
   - `NEXT_TELEMETRY_DISABLED=1`
   - `NODE_ENV=production`
4. انشر من الفرع المرغوب.

> ملاحظة: الرفع على Vercel محدود بحجم دالة الخادم؛ الملفات الكبيرة (حتى 200 ميغابايت)
> تعمل لكن قد تحتاج وقتًا أطول. للملفات الضخمة يُفضَّل Render.

## النشر على Render (مع Neon)

1. أنشئ مشروعًا على **Neon** وانسخ سلسلة الاتصال المجمّعة (pooled).
2. في Render اختر **New → Blueprint** واربط المستودع؛ سيقرأ `render.yaml`.
3. عند الطلب، أدخل سلسلة اتصال Neon في `DATABASE_URL` (موسومة `sync: false`).
4. Render يبني بـ `npm install && npm run build` ويشغّل بـ `npm start` (= `next start`).
5. فحص الصحة على `/api/health`.

## قاعدة البيانات (Neon)

الجدول `content_items` يُنشأ تلقائيًا عند أول تشغيل:

| العمود | النوع | الوصف |
|--------|-------|-------|
| `id` | TEXT | مفتاح رئيسي |
| `title` | VARCHAR(120) | العنوان |
| `category` | TEXT | movies / games / stories |
| `description` | TEXT | الوصف |
| `url` | TEXT | رابط خارجي أو `/api/files/<id>` |
| `meta` | VARCHAR(255) | نص فرعي |
| `cover` | TEXT | غلاف اختياري |
| `source` | TEXT | demo / user |
| `storage` | TEXT | external / local |
| `file_name` | TEXT | اسم الملف الأصلي للتنزيل |
| `file_data` | BYTEA | بايتات الملف المرفوع |
| `file_size` | INTEGER | حجم الملف بالبايت |
| `created_at` | TIMESTAMPTZ | تاريخ الإنشاء |

> أضف فقط المحتوى الذي تملكه أو لديك إذن صريح بنشره.
