'use client';

import { useEffect, useState } from 'react';
import { Moon, Sun } from 'lucide-react';

type Theme = 'light' | 'dark';

export default function ThemeProvider({ children }: { children: React.ReactNode }) {
  const [theme, setTheme] = useState<Theme>('light');

  useEffect(() => {
    const saved = window.localStorage.getItem('rif-theme');
    if (saved === 'dark' || saved === 'light') setTheme(saved);
  }, []);

  useEffect(() => {
    document.documentElement.dataset.theme = theme;
    window.localStorage.setItem('rif-theme', theme);
  }, [theme]);

  const isDark = theme === 'dark';

  return (
    <>
      {children}
      <button
        className="theme-toggle"
        type="button"
        onClick={() => setTheme(current => current === 'dark' ? 'light' : 'dark')}
        aria-label={isDark ? 'التبديل إلى الوضع الفاتح' : 'التبديل إلى الوضع الداكن'}
        title={isDark ? 'الوضع الفاتح' : 'الوضع الداكن'}
      >
        {isDark ? <Sun aria-hidden="true" /> : <Moon aria-hidden="true" />}
      </button>
    </>
  );
}
