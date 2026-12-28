import type { Metadata } from 'next';
import type { ReactNode } from 'react';
import './globals.css';
import './rif-redesign.css';
import ThemeProvider from '@/components/ThemeProvider';

export const metadata: Metadata = {
  title: 'رفّ — أفلام، ألعاب وقصص في مكان واحد',
  description: 'مكتبة رفّ للأفلام والألعاب والقصص، مع البحث والتصنيف وإضافة الروابط ورفع الملفات.',
};

export default function RootLayout({ children }: Readonly<{ children: ReactNode }>) {
  return (
    <html lang="ar" dir="rtl">
      <head>
        <meta name="google-adsense-account" content="ca-pub-2793509852378477" />
      </head>
      <body>
        <ThemeProvider>{children}</ThemeProvider>
      </body>
    </html>
  );
}
