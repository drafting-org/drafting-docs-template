'use client';

import {
  createContext,
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useRef,
  useState,
  type ReactNode,
} from 'react';
import type { ThemeMode } from '@/types/docs';

interface ThemeContextValue {
  theme: ThemeMode;
  setTheme: (next: ThemeMode) => void;
  toggleTheme: () => void;
}

const STORAGE_KEY = 'drafting_theme_mode';

function isThemeMode(value: unknown): value is ThemeMode {
  return value === 'dark' || value === 'light';
}

function readStoredTheme(): ThemeMode | null {
  if (typeof window === 'undefined') return null;
  try {
    const stored = window.localStorage.getItem(STORAGE_KEY);
    return isThemeMode(stored) ? stored : null;
  } catch {
    return null;
  }
}

function writeStoredTheme(mode: ThemeMode): void {
  if (typeof window === 'undefined') return;
  try {
    window.localStorage.setItem(STORAGE_KEY, mode);
  } catch {
    // Ignore storage errors in restricted browsing contexts.
  }
}

function applyThemeToDom(mode: ThemeMode): void {
  if (typeof document === 'undefined') return;
  const root = document.documentElement;
  const isDark = mode === 'dark';
  root.classList.toggle('dark', isDark);
  root.classList.toggle('light', !isDark);
  root.dataset.theme = mode;
  root.style.colorScheme = mode;
}

const ThemeContext = createContext<ThemeContextValue>({
  theme: 'light',
  setTheme: () => undefined,
  toggleTheme: () => undefined,
});

export function ThemeProvider({
  children,
  defaultTheme = 'light',
}: {
  children: ReactNode;
  defaultTheme?: ThemeMode;
}) {
  const [theme, setThemeState] = useState<ThemeMode>(defaultTheme);
  const themeRef = useRef<ThemeMode>(defaultTheme);

  useEffect(() => {
    const stored = readStoredTheme();
    const domTheme = document.documentElement.dataset.theme;
    const hasDarkClass = document.documentElement.classList.contains('dark');
    const initial: ThemeMode =
      stored ?? (isThemeMode(domTheme) ? domTheme : hasDarkClass ? 'dark' : defaultTheme);
    themeRef.current = initial;
    setThemeState(initial);
    applyThemeToDom(initial);

    const handleStorage = (event: StorageEvent) => {
      if (event.key !== STORAGE_KEY) return;
      if (!isThemeMode(event.newValue)) return;
      themeRef.current = event.newValue;
      setThemeState(event.newValue);
      applyThemeToDom(event.newValue);
    };

    window.addEventListener('storage', handleStorage);
    return () => window.removeEventListener('storage', handleStorage);
  }, [defaultTheme]);

  const setTheme = useCallback((next: ThemeMode) => {
    themeRef.current = next;
    setThemeState(next);
    writeStoredTheme(next);
    applyThemeToDom(next);
  }, []);

  const toggleTheme = useCallback(() => {
    const currentlyDark =
      typeof document !== 'undefined'
        ? document.documentElement.classList.contains('dark')
        : themeRef.current === 'dark';
    const next: ThemeMode = currentlyDark ? 'light' : 'dark';
    themeRef.current = next;
    setThemeState(next);
    writeStoredTheme(next);
    applyThemeToDom(next);
  }, []);

  const value = useMemo<ThemeContextValue>(
    () => ({ theme, setTheme, toggleTheme }),
    [theme, setTheme, toggleTheme]
  );

  return <ThemeContext.Provider value={value}>{children}</ThemeContext.Provider>;
}

export function useTheme(): ThemeContextValue {
  return useContext(ThemeContext);
}
