import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import tokens from '../../apps/web/tailwind.config.js';

const root = fileURLToPath(new URL('../../', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '');
await build({
  configFile: false,
  root: `${root}/docs/design`,
  // Deliberately separate from application environment files.
  envDir: `${root}/docs/design/.preview-no-environment`,
  plugins: [react()],
  resolve: { alias: { '@smartmeter/shared': `${root}/packages/shared/src` } },
  css: { postcss: { plugins: [tailwind({ ...tokens, content: [`${root}/apps/web/src/**/*.{ts,tsx}`, `${root}/docs/design/primitives-preview.tsx`] }), autoprefixer()] } },
  build: {
    outDir: `${root}/docs/design/.primitives-preview`,
    emptyOutDir: true,
    rollupOptions: { input: `${root}/docs/design/primitives-preview.html` },
  },
});
