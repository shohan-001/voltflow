import fs from 'node:fs';
import path from 'node:path';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../..');
const LOGO_DIR = path.join(__dirname, 'logo');
const PUBLIC_DIR = path.join(REPO_ROOT, 'apps/web/public');
const EMAIL_DIR = path.join(PUBLIC_DIR, 'brand/email');

const TOKENS = {
  accent: '#D9531E',
  darkBg: '#191C1E',
  darkSurface: '#232729',
  darkFg: '#F1F1E9',
  lightBg: '#F2F2EE',
  lightSurface: '#FDFDFB',
  lightFg: '#242725',
};

const require = createRequire(import.meta.url);

function loadResvg() {
  const candidates = [
    process.env.RESVG_PATH,
    '@resvg/resvg-js',
    path.join(REPO_ROOT, 'node_modules/@resvg/resvg-js'),
  ].filter(Boolean);

  for (const candidate of candidates) {
    try {
      const mod = require(candidate);
      if (mod?.Resvg) return mod.Resvg;
    } catch {
      // try next candidate
    }
  }
  return null;
}

/**
 * Packs PNG buffers into a multi-resolution Windows ICO container (16, 32, 48).
 */
function buildIcoFromPngs(entries) {
  const headerSize = 6;
  const dirEntrySize = 16;
  const header = Buffer.alloc(headerSize);
  header.writeUInt16LE(0, 0); // reserved
  header.writeUInt16LE(1, 2); // type = 1 (icon)
  header.writeUInt16LE(entries.length, 4);

  let offset = headerSize + dirEntrySize * entries.length;
  const dirBuffers = [];
  const dataBuffers = [];

  for (const { size, png } of entries) {
    const dir = Buffer.alloc(dirEntrySize);
    dir.writeUInt8(size >= 256 ? 0 : size, 0); // width
    dir.writeUInt8(size >= 256 ? 0 : size, 1); // height
    dir.writeUInt8(0, 2); // color palette
    dir.writeUInt8(0, 3); // reserved
    dir.writeUInt16LE(1, 4); // color planes
    dir.writeUInt16LE(32, 6); // bits per pixel
    dir.writeUInt32LE(png.length, 8);
    dir.writeUInt32LE(offset, 12);
    dirBuffers.push(dir);
    dataBuffers.push(png);
    offset += png.length;
  }

  return Buffer.concat([header, ...dirBuffers, ...dataBuffers]);
}

function renderSvgToPng(Resvg, svg, width, background) {
  const opts = { fitTo: { mode: 'width', value: width } };
  if (background) opts.background = background;
  return Buffer.from(new Resvg(svg, opts).render().asPng());
}

async function main() {
  const Resvg = loadResvg();
  if (!Resvg) {
    console.error(
      [
        'Error: @resvg/resvg-js is not installed.',
        'Manual steps to run this script without modifying package.json:',
        '  1. Install @resvg/resvg-js in a temporary directory: npm install --prefix /tmp/resvg @resvg/resvg-js',
        '  2. Run: RESVG_PATH=/tmp/resvg/node_modules/@resvg/resvg-js node docs/brand/build-assets.mjs',
      ].join('\n')
    );
    process.exit(1);
  }

  fs.mkdirSync(PUBLIC_DIR, { recursive: true });
  fs.mkdirSync(EMAIL_DIR, { recursive: true });

  const markLightSvg = fs.readFileSync(path.join(LOGO_DIR, 'voltflow-mark.svg'), 'utf8');
  const markDarkSvg = fs.readFileSync(path.join(LOGO_DIR, 'voltflow-mark-reversed.svg'), 'utf8');
  const horizLightSvg = fs.readFileSync(path.join(LOGO_DIR, 'voltflow-horizontal.svg'), 'utf8');
  const horizDarkSvg = fs.readFileSync(path.join(LOGO_DIR, 'voltflow-horizontal-reversed.svg'), 'utf8');
  const ogMasterSvg = fs.readFileSync(path.join(LOGO_DIR, 'voltflow-og-master.svg'), 'utf8');

  // 1. Adaptive favicon.svg (light & dark via prefers-color-scheme)
  const faviconSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <style>
    .bg { fill: ${TOKENS.lightFg}; }
    .v { stroke: ${TOKENS.lightSurface}; }
    .f { stroke: ${TOKENS.accent}; }
    @media (prefers-color-scheme: dark) {
      .bg { fill: ${TOKENS.darkFg}; }
      .v { stroke: ${TOKENS.lightFg}; }
    }
  </style>
  <rect class="bg" width="64" height="64" rx="16"/>
  <g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="6">
    <path class="v" d="M13 18 L25 46 L37 18"/>
    <path class="f" d="M37 18 H51 M32 32 H47"/>
  </g>
</svg>\n`;
  fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon.svg'), faviconSvg, 'utf8');

  // 2. Single-colour safari-pinned-tab.svg
  const safariPinnedSvg = `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 64 64">
  <g fill="none" stroke="#000000" stroke-linecap="round" stroke-linejoin="round" stroke-width="6">
    <rect x="3" y="3" width="58" height="58" rx="14"/>
    <path d="M14 19 L25 45 L36 19"/>
    <path d="M36 19 H50 M31 32 H46"/>
  </g>
</svg>\n`;
  fs.writeFileSync(path.join(PUBLIC_DIR, 'safari-pinned-tab.svg'), safariPinnedSvg, 'utf8');

  // 3. Favicons (PNG + multi-size ICO 16/32/48)
  const png16 = renderSvgToPng(Resvg, markLightSvg, 16);
  const png32 = renderSvgToPng(Resvg, markLightSvg, 32);
  const png48 = renderSvgToPng(Resvg, markLightSvg, 48);
  fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon-16x16.png'), png16);
  fs.writeFileSync(path.join(PUBLIC_DIR, 'favicon-32x32.png'), png32);
  fs.writeFileSync(
    path.join(PUBLIC_DIR, 'favicon.ico'),
    buildIcoFromPngs([
      { size: 16, png: png16 },
      { size: 32, png: png32 },
      { size: 48, png: png48 },
    ])
  );

  // 4. Apple Touch Icon (180x180 opaque background)
  const appleTouchSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="180" height="180" viewBox="0 0 180 180">
  <rect width="180" height="180" fill="${TOKENS.darkBg}"/>
  <g transform="translate(26 26) scale(2)">
    <rect width="64" height="64" rx="16" fill="${TOKENS.darkFg}"/>
    <g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="6">
      <path d="M13 18 L25 46 L37 18" stroke="${TOKENS.lightFg}"/>
      <path d="M37 18 H51 M32 32 H47" stroke="${TOKENS.accent}"/>
    </g>
  </g>
</svg>\n`;
  fs.writeFileSync(path.join(PUBLIC_DIR, 'apple-touch-icon.png'), renderSvgToPng(Resvg, appleTouchSvg, 180, TOKENS.darkBg));

  // 5. PWA Icons (192, 512, maskable-512 with 80% safe zone)
  fs.writeFileSync(path.join(PUBLIC_DIR, 'icon-192.png'), renderSvgToPng(Resvg, markDarkSvg, 192));
  fs.writeFileSync(path.join(PUBLIC_DIR, 'icon-512.png'), renderSvgToPng(Resvg, markDarkSvg, 512));

  // Maskable: 80% safe zone = 409.6px inside 512px -> scale VF strokes inside 512x512 opaque background
  const maskableSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="512" height="512" viewBox="0 0 512 512">
  <rect width="512" height="512" fill="${TOKENS.darkBg}"/>
  <g transform="translate(86 86) scale(5.3125)">
    <rect width="64" height="64" rx="16" fill="${TOKENS.darkFg}"/>
    <g fill="none" stroke-linecap="round" stroke-linejoin="round" stroke-width="6">
      <path d="M13 18 L25 46 L37 18" stroke="${TOKENS.lightFg}"/>
      <path d="M37 18 H51 M32 32 H47" stroke="${TOKENS.accent}"/>
    </g>
  </g>
</svg>\n`;
  fs.writeFileSync(path.join(PUBLIC_DIR, 'icon-maskable-512.png'), renderSvgToPng(Resvg, maskableSvg, 512, TOKENS.darkBg));

  // 6. manifest.webmanifest
  const manifest = {
    name: 'VoltFlow',
    short_name: 'VoltFlow',
    description: 'Know what every outlet uses — smart energy meter monitoring and remote switching.',
    start_url: '/',
    display: 'standalone',
    theme_color: TOKENS.darkBg,
    background_color: TOKENS.darkBg,
    icons: [
      { src: '/icon-192.png', sizes: '192x192', type: 'image/png' },
      { src: '/icon-512.png', sizes: '512x512', type: 'image/png' },
      { src: '/icon-maskable-512.png', sizes: '512x512', type: 'image/png', purpose: 'maskable' },
    ],
  };
  fs.writeFileSync(path.join(PUBLIC_DIR, 'manifest.webmanifest'), JSON.stringify(manifest, null, 2) + '\n', 'utf8');

  // 7. OG Image (1200x630)
  fs.writeFileSync(path.join(PUBLIC_DIR, 'og-image.png'), renderSvgToPng(Resvg, ogMasterSvg, 1200, TOKENS.darkBg));

  // 8. Email assets (96x96 badge, lockup@2x on white, lockup-dark@2x on dark surface, each < 20 KB)
  const emailBadge = renderSvgToPng(Resvg, markLightSvg, 96);
  const emailLockupLight = renderSvgToPng(Resvg, horizLightSvg, 536, '#FFFFFF');
  const emailLockupDark = renderSvgToPng(Resvg, horizDarkSvg, 536, TOKENS.darkSurface);

  // Add 16px breathing padding around email lockups at 2x (536x128 -> padded to 568x160)
  const paddedLightSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="80" viewBox="0 0 300 80"><rect width="300" height="80" fill="#FFFFFF"/><g transform="translate(16 8)">${horizLightSvg.replace(/<\/?svg[^>]*>/g, '')}</g></svg>`;
  const paddedDarkSvg = `<svg xmlns="http://www.w3.org/2000/svg" width="300" height="80" viewBox="0 0 300 80"><rect width="300" height="80" fill="${TOKENS.darkSurface}"/><g transform="translate(16 8)">${horizDarkSvg.replace(/<\/?svg[^>]*>/g, '')}</g></svg>`;
  const emailLockupLightPadded = renderSvgToPng(Resvg, paddedLightSvg, 600, '#FFFFFF');
  const emailLockupDarkPadded = renderSvgToPng(Resvg, paddedDarkSvg, 600, TOKENS.darkSurface);

  fs.writeFileSync(path.join(EMAIL_DIR, 'logo-badge.png'), emailBadge);
  fs.writeFileSync(path.join(EMAIL_DIR, 'logo-lockup@2x.png'), emailLockupLightPadded);
  fs.writeFileSync(path.join(EMAIL_DIR, 'logo-lockup-dark@2x.png'), emailLockupDarkPadded);

  for (const [name, buf] of [
    ['logo-badge.png', emailBadge],
    ['logo-lockup@2x.png', emailLockupLightPadded],
    ['logo-lockup-dark@2x.png', emailLockupDarkPadded],
  ]) {
    const kb = (buf.length / 1024).toFixed(2);
    console.log(`Email asset ${name}: ${buf.length} bytes (${kb} KB)`);
    if (buf.length >= 20 * 1024) {
      throw new Error(`Email asset ${name} exceeded 20 KB (${buf.length} bytes)`);
    }
  }

  console.log('Successfully built all brand assets into', PUBLIC_DIR);
}

main().catch((err) => {
  console.error(err);
  process.exit(1);
});
