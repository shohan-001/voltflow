/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  theme: {
    extend: {
      colors: {
        background: 'rgb(var(--color-bg) / <alpha-value>)',
        surface: 'rgb(var(--color-surface) / <alpha-value>)',
        'surface-elevated': 'rgb(var(--color-surface-elevated) / <alpha-value>)',
        border: 'rgb(var(--color-border) / <alpha-value>)',
        foreground: 'rgb(var(--color-fg) / <alpha-value>)',
        'muted-foreground': 'rgb(var(--color-fg-muted) / <alpha-value>)',
        primary: {
          DEFAULT: '#FF6600',
          hover: '#FF7A00',
          muted: 'rgba(255, 102, 0, 0.15)',
        },
        cyan: {
          electric: '#00E5FF',
        },
        emerald: {
          neon: '#00E676',
        },
        crimson: {
          alert: '#FF1744',
        },
      },
      fontFamily: {
        sans: ['Inter', 'system-ui', 'sans-serif'],
        mono: ['JetBrains Mono', 'Fira Code', 'monospace'],
      },
      boxShadow: {
        glow: '0 0 20px -3px rgba(255, 102, 0, 0.35)',
        'glow-cyan': '0 0 20px -3px rgba(0, 229, 255, 0.35)',
        'glow-crimson': '0 0 20px -3px rgba(255, 23, 68, 0.4)',
      },
    },
  },
  plugins: [],
};
