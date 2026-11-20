import React from 'react';
import { act, cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { ThemeProvider, useTheme } from '../ThemeContext';

const listeners = new Set<() => void>();
let dark = false;

function setSystemTheme(isDark: boolean) {
  act(() => {
    dark = isDark;
    listeners.forEach((listener) => listener());
  });
}

function ThemeControls() {
  const { theme, toggleTheme, setTheme } = useTheme();
  return (
    <>
      <output>{theme}</output>
      <button onClick={toggleTheme}>Toggle theme</button>
      <button onClick={() => setTheme('light')}>Use light</button>
    </>
  );
}

beforeEach(() => {
  dark = false;
  listeners.clear();
  localStorage.removeItem('smart_meter_theme');
  document.documentElement.className = '';
  vi.stubGlobal('matchMedia', vi.fn(() => ({
    get matches() { return dark; },
    addEventListener: (_event: string, listener: () => void) => listeners.add(listener),
    removeEventListener: (_event: string, listener: () => void) => listeners.delete(listener),
  })));
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  localStorage.removeItem('smart_meter_theme');
  document.documentElement.className = '';
});

describe('ThemeProvider preferences', () => {
  it.each([false, true])('follows the initial system setting (dark=%s) without saving a preference', (isDark) => {
    dark = isDark;
    render(<ThemeProvider><ThemeControls /></ThemeProvider>);
    expect(screen.getByRole('status')).toHaveTextContent(isDark ? 'dark' : 'light');
    expect(document.documentElement).toHaveClass(isDark ? 'dark' : 'light');
    expect(localStorage.getItem('smart_meter_theme')).toBeNull();
  });

  it('follows live OS changes until an explicit choice is made', () => {
    render(<ThemeProvider><ThemeControls /></ThemeProvider>);
    setSystemTheme(true);
    expect(document.documentElement).toHaveClass('dark');
    expect(document.documentElement).not.toHaveClass('light');
    setSystemTheme(false);
    expect(document.documentElement).toHaveClass('light');
    expect(localStorage.getItem('smart_meter_theme')).toBeNull();
  });

  it('respects an existing saved preference', () => {
    localStorage.setItem('smart_meter_theme', 'dark');
    render(<ThemeProvider><ThemeControls /></ThemeProvider>);
    expect(document.documentElement).toHaveClass('dark');
  });

  it('persists toggle choices and retains them across OS changes and remounts', () => {
    const view = render(<ThemeProvider><ThemeControls /></ThemeProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Toggle theme' }));
    expect(localStorage.getItem('smart_meter_theme')).toBe('dark');
    setSystemTheme(true);
    setSystemTheme(false);
    expect(document.documentElement).toHaveClass('dark');
    view.unmount();
    render(<ThemeProvider><ThemeControls /></ThemeProvider>);
    expect(screen.getByRole('status')).toHaveTextContent('dark');
  });

  it('preserves the setTheme API and cleans up its OS subscription', () => {
    dark = true;
    const view = render(<ThemeProvider><ThemeControls /></ThemeProvider>);
    fireEvent.click(screen.getByRole('button', { name: 'Use light' }));
    expect(localStorage.getItem('smart_meter_theme')).toBe('light');
    expect(document.documentElement).toHaveClass('light');
    expect(listeners.size).toBe(1);
    view.unmount();
    expect(listeners.size).toBe(0);
  });
});
