import { fileURLToPath } from 'node:url';
import { build } from 'vite';
import react from '@vitejs/plugin-react';
import tailwind from 'tailwindcss';
import autoprefixer from 'autoprefixer';
import tokens from '../../apps/web/tailwind.config.js';

const root = fileURLToPath(new URL('../../', import.meta.url)).replaceAll('\\', '/').replace(/\/$/, '');
const state = `${root}/docs/design/shell-preview-state.tsx`;
await build({
  configFile: false,
  root: `${root}/docs/design`,
  envDir: `${root}/docs/design/.preview-no-environment`,
  define: { 'import.meta.env.VITE_USE_MOCK': JSON.stringify('true') },
  plugins: [react()],
  resolve: { alias: [
    { find: /^.*\/context\/(AuthContext|DeviceContext|WebSocketContext)$/, replacement: state },
    { find: /^.*\/context\/ThemeContext$/, replacement: `${root}/apps/web/src/context/ThemeContext.tsx` },
    { find: /^.*\/hooks\/usePendingOwnerRequests$/, replacement: state },
    { find: /^.*\/lib\/api$/, replacement: state },
    { find: /^.*\/devices\/JoinDeviceModal$/, replacement: `${root}/docs/design/shell-preview-join.tsx` },
    { find: '@smartmeter/shared', replacement: `${root}/packages/shared/src` },
  ] },
  css: { postcss: { plugins: [tailwind({ ...tokens, content: [`${root}/apps/web/src/**/*.{ts,tsx}`, `${root}/docs/design/shell-preview*.tsx`] }), autoprefixer()] } },
  build: { outDir: `${root}/docs/design/.shell-preview`, emptyOutDir: true, rollupOptions: { input: `${root}/docs/design/shell-preview.html` } },
});
