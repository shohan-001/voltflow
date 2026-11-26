import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { EMAIL_SAMPLES } from '../src/services/emailTestAllowlist';
import { escapeHtml } from '../src/services/emailTemplates';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const REPO_ROOT = path.resolve(__dirname, '../../..');
const PREVIEW_DIR = path.join(REPO_ROOT, 'docs/brand/emails/preview');

const appBaseUrl = process.env.APP_BASE_URL || 'https://voltflow.isharaka.tech';

fs.mkdirSync(PREVIEW_DIR, { recursive: true });

const cards: string[] = [];

for (const sample of EMAIL_SAMPLES) {
  const rendered = sample.render(appBaseUrl);
  const htmlFile = `${sample.name}.html`;
  const txtFile = `${sample.name}.txt`;
  fs.writeFileSync(path.join(PREVIEW_DIR, htmlFile), rendered.html, 'utf8');
  fs.writeFileSync(path.join(PREVIEW_DIR, txtFile), rendered.text, 'utf8');

  const sizeKb = (Buffer.byteLength(rendered.html, 'utf8') / 1024).toFixed(2);
  const unsub = rendered.headers?.['List-Unsubscribe'] ? 'Yes' : 'No';

  cards.push(`
  <section class="sample">
    <div class="meta">
      <h2>${escapeHtml(sample.label)} <code>${escapeHtml(sample.name)}</code></h2>
      <p><strong>Subject (${rendered.subject.length} chars):</strong> ${escapeHtml(rendered.subject)} · <strong>HTML:</strong> ${sizeKb} KB · <strong>List-Unsubscribe:</strong> ${unsub}</p>
      <p><a href="${htmlFile}">Open standalone HTML</a> · <a href="${txtFile}">Open plain text</a></p>
    </div>
    <div class="viewports">
      <div>
        <div class="vp-label">Desktop (600 px) — Light</div>
        <iframe src="${htmlFile}" width="600" height="540" loading="lazy"></iframe>
      </div>
      <div>
        <div class="vp-label">Mobile (375 px) — Light</div>
        <iframe src="${htmlFile}" width="375" height="540" loading="lazy"></iframe>
      </div>
      <div>
        <div class="vp-label">Desktop (600 px) — Dark Simulation</div>
        <div class="dark-sim">
          <iframe src="${htmlFile}" width="600" height="540" loading="lazy"></iframe>
        </div>
      </div>
    </div>
  </section>`);
}

const indexHtml = `<!doctype html>
<html lang="en">
<head>
<meta charset="utf-8" />
<meta name="viewport" content="width=device-width, initial-scale=1" />
<title>VoltFlow Email Templates Preview</title>
<style>
  * { box-sizing: border-box; }
  body { margin: 0; padding: 32px; font-family: system-ui, -apple-system, sans-serif; background: #F2F2EE; color: #242725; }
  h1, h2 { margin: 0 0 8px; }
  .sample { margin-bottom: 40px; padding: 24px; background: #FDFDFB; border: 1px solid #D8DCD5; border-radius: 16px; }
  .meta { margin-bottom: 16px; font-size: 14px; }
  .viewports { display: flex; flex-wrap: wrap; gap: 20px; align-items: flex-start; }
  .vp-label { font-size: 12px; font-weight: 600; margin-bottom: 6px; color: #555B58; }
  iframe { border: 1px solid #D8DCD5; border-radius: 12px; background: #F2F2EE; }
  .dark-sim { padding: 8px; background: #191C1E; border-radius: 14px; color-scheme: dark; }
  .dark-sim iframe { filter: invert(0.9) hue-rotate(180deg); }
</style>
</head>
<body>
  <h1>VoltFlow Email Templates Preview</h1>
  <p>Generated against <code>${escapeHtml(appBaseUrl)}</code>. Dark simulation approximates forced dark-mode clients; true <code>prefers-color-scheme: dark</code> renders natively in Apple Mail / Outlook macOS / iOS Mail.</p>
  ${cards.join('\n')}
</body>
</html>
`;

fs.writeFileSync(path.join(PREVIEW_DIR, 'index.html'), indexHtml, 'utf8');
console.log(`Generated ${EMAIL_SAMPLES.length} email previews in ${PREVIEW_DIR}`);
console.log('Screenshots skipped: no headless browser (playwright/puppeteer) installed in workspace.');
