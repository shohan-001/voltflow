import React, { createContext, useContext, useState } from 'react';
import { useColorScheme } from 'react-native';

export interface ThemeColors {
  background: string;
  surface: string;
  surfaceElevated: string;
  border: string;
  text: string;
  textMuted: string;
  primary: string;
  primaryHover: string;
  primaryMuted: string;
  cyan: string;
  emerald: string;
  crimson: string;
  amber: string;
}

export const darkTheme: ThemeColors = {
  background: '#0B0E14',
  surface: '#141923',
  surfaceElevated: '#1C2333',
  border: '#263044',
  text: '#F1F5F9',
  textMuted: '#94A3B8',
  primary: '#FF6600',
  primaryHover: '#FF7A00',
  primaryMuted: 'rgba(255, 102, 0, 0.15)',
  cyan: '#00E5FF',
  emerald: '#00E676',
  crimson: '#FF1744',
  amber: '#FFB300',
};

export const lightTheme: ThemeColors = {
  background: '#F8F9FA',
  surface: '#FFFFFF',
  surfaceElevated: '#F1F3F5',
  border: '#DEE2E6',
  text: '#212529',
  textMuted: '#6C757D',
  primary: '#FF6600',
  primaryHover: '#FF7A00',
  primaryMuted: 'rgba(255, 102, 0, 0.12)',
  cyan: '#00ACC1',
  emerald: '#2E7D32',
  crimson: '#D32F2F',
  amber: '#F57C00',
};

interface ThemeContextValue {
  theme: 'dark' | 'light';
  colors: ThemeColors;
  toggleTheme: () => void;
  setTheme: (t: 'dark' | 'light') => void;
}

const ThemeContext = createContext<ThemeContextValue | undefined>(undefined);

export function ThemeProvider({ children }: { children: React.ReactNode }) {
  const systemScheme = useColorScheme();
  const [theme, setTheme] = useState<'dark' | 'light'>(
    systemScheme === 'light' ? 'light' : 'dark'
  );

  const colors = theme === 'dark' ? darkTheme : lightTheme;

  const toggleTheme = () => {
    setTheme((prev) => (prev === 'dark' ? 'light' : 'dark'));
  };

  return (
    <ThemeContext.Provider value={{ theme, colors, toggleTheme, setTheme }}>
      {children}
    </ThemeContext.Provider>
  );
}

export function useTheme() {
  const context = useContext(ThemeContext);
  if (!context) {
    throw new Error('useTheme must be used within a ThemeProvider');
  }
  return context;
}
