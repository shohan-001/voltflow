import fs from 'node:fs';
import path from 'node:path';
import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { THEME_COLORS, THEME_STORAGE_KEY, ThemeProvider, useTheme } from '../ThemeContext';

const listeners = new Set<() => void>();
let dark = false;

function setSystemTheme(isDark: boolean) {
  act(() => {
    dark = isDark;
    listeners.forEach((listener) => listener());
  });
}

function ThemeControls() {
  const { theme, preference, toggleTheme, setTheme } = useTheme();
  return (
    <>
      <output data-testid="resolved-theme">{theme}</output>
      <output data-testid="theme-preference">{preference}</output>
      <button onClick={toggleTheme}>Toggle theme</button>
      <button onClick={() => setTheme('light')}>Use light</button>
      <button onClick={() => setTheme('dark')}>Use dark</button>
      <button onClick={() => setTheme('system')}>Use system</button>
    </>
  );
}

function ensureThemeMetas() {
  let themeColor = document.querySelector('meta[name="theme-color"]');
  if (!themeColor) {
    themeColor = document.createElement('meta');
    themeColor.setAttribute('name', 'theme-color');
    document.head.appendChild(themeColor);
  }
  themeColor.setAttribute('content', THEME_COLORS.light);

  let colorScheme = document.querySelector('meta[name="color-scheme"]');
  if (!colorScheme) {
    colorScheme = document.createElement('meta');
    colorScheme.setAttribute('name', 'color-scheme');
    document.head.appendChild(colorScheme);
  }
  colorScheme.setAttribute('content', 'light');
}

const webRoot = path.resolve(process.cwd());
const themeInitScriptPath = path.join(webRoot, 'public', 'theme-init.js');
const indexHtmlPath = path.join(webRoot, 'index.html');
const themeInitScriptSource = fs.readFileSync(themeInitScriptPath, 'utf8');

function runThemeInitScript() {
  // Execute the exact external script shipped in public/theme-init.js
  new Function(themeInitScriptSource)();
}

beforeEach(() => {
  dark = false;
  listeners.clear();
  localStorage.removeItem(THEME_STORAGE_KEY);
  document.documentElement.className = '';
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-theme-preference');
  document.documentElement.style.colorScheme = '';
  ensureThemeMetas();

  vi.stubGlobal('matchMedia', vi.fn(() => ({
    get matches() { return dark; },
    addEventListener: (_event: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_event: string, listener: () => void) => listeners.delete(listener),
  })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.removeItem(THEME_STORAGE_KEY);
  document.documentElement.className = '';
  document.documentElement.removeAttribute('data-theme');
  document.documentElement.removeAttribute('data-theme-preference');
  document.documentElement.style.colorScheme = '';
});

describe('ThemeProvider preferences', () => {
  it.each([false, true])(
    'defaults to light on first visit (no stored value) regardless of OS setting (dark=%s)',
    (isDark) => {
      dark = isDark;
      render(<ThemeProvider><ThemeControls /></ThemeProvider>);
      expect(screen.getByTestId('resolved-theme')).toHaveTextContent('light');
      expect(screen.getByTestId('theme-preference')).toHaveTextContent('light');
      expect(document.documentElement).toHaveClass('light');
      expect(document.documentElement).not.toHaveClass('dark');
      expect(document.documentElement).toHaveAttribute('data-theme', 'light');
      expect(document.documentElement.style.colorScheme).toBe('light');
      expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute('content', THEME_COLORS.light);
      expect(document.querySelector('meta[name="color-scheme"]')).toHaveAttribute('content', 'light');
      expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
    }
  );

  it('ignores OS changes while on default light until system mode is chosen', () => {
    render(<ThemeProvider><ThemeControls /></ThemeProvider>);
    setSystemTheme(true);
    expect(document.documentElement).toHaveClass('light');
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBeNull();
  });

  it('honours a stored "dark" preference and updates meta tags and color-scheme', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    render(<ThemeProvider><ThemeControls /></ThemeProvider>);
    expect(screen.getByTestId('resolved-theme')).toHaveTextContent('dark');
    expect(screen.getByTestId('theme-preference')).toHaveTextContent('dark');
    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute('content', THEME_COLORS.dark);
    expect(document.querySelector('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark');
  });

  it.each([false, true])(
    'honours a stored "system" preference (osDark=%s) and reacts to live OS changes',
    (osDark) => {
      dark = osDark;
      localStorage.setItem(THEME_STORAGE_KEY, 'system');
      render(<ThemeProvider><ThemeControls /></ThemeProvider>);
      expect(screen.getByTestId('theme-preference')).toHaveTextContent('system');
      expect(screen.getByTestId('resolved-theme')).toHaveTextContent(osDark ? 'dark' : 'light');
      expect(document.documentElement).toHaveAttribute('data-theme', osDark ? 'dark' : 'light');
      expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute(
        'content',
        osDark ? THEME_COLORS.dark : THEME_COLORS.light
      );

      setSystemTheme(!osDark);
      expect(screen.getByTestId('resolved-theme')).toHaveTextContent(!osDark ? 'dark' : 'light');
      expect(document.documentElement).toHaveAttribute('data-theme', !osDark ? 'dark' : 'light');
      expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute(
        'content',
        !osDark ? THEME_COLORS.dark : THEME_COLORS.light
      );
    }
  );

  it('persists toggle and explicit choices across OS changes and remounts', () => {
    const view = render(<ThemeProvider><ThemeControls /></ThemeProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Toggle theme' }));
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('dark');
    setSystemTheme(false);
    expect(document.documentElement).toHaveClass('dark');
    view.unmount();

    const view2 = render(<ThemeProvider><ThemeControls /></ThemeProvider>);
    expect(screen.getByTestId('resolved-theme')).toHaveTextContent('dark');
    fireEvent.click(screen.getByRole('button', { name: 'Use system' }));
    expect(localStorage.getItem(THEME_STORAGE_KEY)).toBe('system');
    expect(screen.getByTestId('resolved-theme')).toHaveTextContent('light');
    view2.unmount();

    dark = true;
    render(<ThemeProvider><ThemeControls /></ThemeProvider>);
    expect(screen.getByTestId('theme-preference')).toHaveTextContent('system');
    expect(screen.getByTestId('resolved-theme')).toHaveTextContent('dark');
  });

  it('cleans up its OS matchMedia subscription on unmount', () => {
    const view = render(<ThemeProvider><ThemeControls /></ThemeProvider>);
    expect(listeners.size).toBe(1);
    view.unmount();
    expect(listeners.size).toBe(0);
  });
});

describe('External pre-paint script (public/theme-init.js)', () => {
  it('is referenced as an external script in index.html with no inline scripts', () => {
    const html = fs.readFileSync(indexHtmlPath, 'utf8');
    expect(html).toContain('<script src="/theme-init.js"></script>');
    const scriptTags = html.match(/<script\b[^>]*>[\s\S]*?<\/script>/gi) || [];
    for (const tag of scriptTags) {
      expect(tag).toMatch(/\bsrc="/i);
      const inner = tag.replace(/^<script\b[^>]*>/i, '').replace(/<\/script>$/i, '').trim();
      expect(inner).toBe('');
    }
  });

  it('sets light theme attributes and meta tags when no preference is stored, even on a dark OS', () => {
    dark = true;
    runThemeInitScript();
    expect(document.documentElement).toHaveClass('light');
    expect(document.documentElement).not.toHaveClass('dark');
    expect(document.documentElement).toHaveAttribute('data-theme', 'light');
    expect(document.documentElement).toHaveAttribute('data-theme-preference', 'light');
    expect(document.documentElement.style.colorScheme).toBe('light');
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute('content', THEME_COLORS.light);
    expect(document.querySelector('meta[name="color-scheme"]')).toHaveAttribute('content', 'light');
  });

  it('sets dark theme attributes and meta tags when "dark" is stored', () => {
    localStorage.setItem(THEME_STORAGE_KEY, 'dark');
    runThemeInitScript();
    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement).toHaveAttribute('data-theme', 'dark');
    expect(document.documentElement).toHaveAttribute('data-theme-preference', 'dark');
    expect(document.documentElement.style.colorScheme).toBe('dark');
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute('content', THEME_COLORS.dark);
    expect(document.querySelector('meta[name="color-scheme"]')).toHaveAttribute('content', 'dark');
  });

  it.each([false, true])('honours stored "system" preference before first paint (osDark=%s)', (osDark) => {
    dark = osDark;
    localStorage.setItem(THEME_STORAGE_KEY, 'system');
    runThemeInitScript();
    const expected = osDark ? 'dark' : 'light';
    expect(document.documentElement).toHaveClass(expected);
    expect(document.documentElement).toHaveAttribute('data-theme', expected);
    expect(document.documentElement).toHaveAttribute('data-theme-preference', 'system');
    expect(document.documentElement.style.colorScheme).toBe(expected);
    expect(document.querySelector('meta[name="theme-color"]')).toHaveAttribute('content', THEME_COLORS[expected]);
  });
});
