const color = (name) => `rgb(var(--color-${name}) / <alpha-value>)`;

/** @type {import('tailwindcss').Config} */
export default {
  darkMode: 'class',
  content: ['./index.html', './src/**/*.{js,ts,jsx,tsx}'],
  // Device-ID normalization regexes are source code, not arbitrary CSS utilities.
  blocklist: ['[-:\\s]'],
  theme: {
    // Flat surfaces; focus indicators use an outline, not a shadow.
    boxShadow: {
      DEFAULT: 'none', sm: 'none', md: 'none', lg: 'none', xl: 'none',
      '2xl': 'none', inner: 'none', none: 'none',
      glow: 'none', 'glow-cyan': 'none', 'glow-crimson': 'none',
    },
    extend: {
      colors: {
        background: color('bg'),
        surface: color('surface'),
        'surface-elevated': color('surface-elevated'),
        'surface-hover': color('surface-hover'),
        border: color('border'),
        'border-control': color('border-control'),
        foreground: color('fg'),
        'muted-foreground': color('fg-muted'),
        focus: color('focus'),
        scrim: color('scrim'),
        primary: {
          DEFAULT: color('primary'),
          hover: color('primary-hover'),
          foreground: color('primary-fg'),
          // Compatibility for existing neutral selection surfaces.
          muted: color('surface-hover'),
        },
        accent: { DEFAULT: color('accent'), foreground: color('accent-fg') },
        success: { DEFAULT: color('success'), foreground: color('success-fg') },
        warning: { DEFAULT: color('warning'), foreground: color('warning-fg') },
        danger: {
          DEFAULT: color('danger'),
          foreground: color('danger-fg'),
          hover: color('danger-hover'),
          'on-solid': color('danger-on-solid'),
        },
        // Keep existing utility names during the component/page checkpoints.
        cyan: { electric: color('fg-muted') },
        emerald: { neon: color('success') },
        crimson: { alert: color('danger') },
      },
      // Text and non-text accents intentionally have different contrast roles.
      textColor: {
        primary: { DEFAULT: color('accent-fg'), hover: color('accent-fg') },
        accent: { DEFAULT: color('accent-fg') },
        success: { DEFAULT: color('success-fg') },
        warning: { DEFAULT: color('warning-fg') },
        danger: { DEFAULT: color('danger-fg') },
        emerald: { neon: color('success-fg') },
        crimson: { alert: color('danger-fg') },
      },
      fontFamily: {
        sans: ['IBM Plex Sans', 'system-ui', 'sans-serif'],
        display: ['IBM Plex Sans', 'system-ui', 'sans-serif'],
        // Legacy font-mono is used on whole tables and telemetry containers.
        // Keep them in the UI family; font-code is only for IDs/claim codes.
        mono: ['IBM Plex Sans', 'system-ui', 'sans-serif'],
        code: ['JetBrains Mono', 'ui-monospace', 'monospace'],
      },
      fontSize: {
        'display-hero': ['clamp(3.5rem, 6vw, 5.5rem)', { lineHeight: '1.05', letterSpacing: '-0.055em', fontWeight: '300' }],
        'display-hero-mobile': ['3.5rem', { lineHeight: '1.1', letterSpacing: '-0.045em', fontWeight: '300' }],
        'headline-lg': ['1.75rem', { lineHeight: '2.125rem', letterSpacing: '-0.045em', fontWeight: '500' }],
        'headline-lg-mobile': ['1.375rem', { lineHeight: '1.75rem', letterSpacing: '-0.035em', fontWeight: '500' }],
        'headline-md': ['1.25rem', { lineHeight: '1.75rem', letterSpacing: '-0.01em', fontWeight: '500' }],
        'headline-sm': ['1rem', { lineHeight: '1.5rem', fontWeight: '600' }],
        'body-lg': ['1.125rem', { lineHeight: '1.75rem' }],
        'body-md': ['0.875rem', { lineHeight: '1.375rem' }],
        'body-sm': ['0.75rem', { lineHeight: '1.125rem' }],
        'label-md': ['0.875rem', { lineHeight: '1.25rem', fontWeight: '500' }],
        'label-sm': ['0.8125rem', { lineHeight: '1.125rem', fontWeight: '500' }],
        'metric-large': ['2.25rem', { lineHeight: '1', letterSpacing: '-0.02em', fontWeight: '300' }],
        'code-sm': ['0.75rem', { lineHeight: '1rem' }],
      },
      borderRadius: { control: 'var(--radius-control)', panel: 'var(--radius-panel)', dialog: 'var(--radius-dialog)', chip: 'var(--radius-chip)', sm: '0.125rem', DEFAULT: '0.25rem', md: '0.375rem', lg: '0.5rem', xl: '0.75rem' },
      spacing: {
        gutter: '1rem', 'gutter-desktop': '1.5rem', margin: '1rem', 'margin-desktop': '2rem',
        'space-xs': '0.25rem', 'space-sm': '0.5rem', 'space-md': '1rem', 'space-lg': '1.5rem', 'space-xl': '2rem',
        sidebar: '15rem', rail: '4rem', touch: '2.75rem',
      },
      maxWidth: { canvas: '90rem' },
    },
  },
  plugins: [],
};
