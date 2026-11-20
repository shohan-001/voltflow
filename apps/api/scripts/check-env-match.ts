import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';

function parseEnvValue(content: string, key: string): string | null {
  const lines = content.split(/\r?\n/);
  for (const line of lines) {
    const trimmed = line.trim();
    if (!trimmed || trimmed.startsWith('#')) continue;
    const idx = trimmed.indexOf('=');
    if (idx !== -1) {
      const k = trimmed.substring(0, idx).trim();
      if (k === key) {
        return trimmed.substring(idx + 1).trim().replace(/^['"]|['"]$/g, '');
      }
    }
  }
  return null;
}

function extractProjectRef(urlStr: string | null): string {
  if (!urlStr) return '(not set)';
  try {
    const u = new URL(urlStr.trim());
    const hostname = u.hostname;
    const parts = hostname.split('.');
    if (parts.length >= 3 && parts[1] === 'supabase') {
      return parts[0];
    }
    return hostname;
  } catch {
    return '(invalid URL)';
  }
}

function classifyApiUrl(apiUrl: string | null): string {
  if (!apiUrl) {
    return 'not explicitly set (defaults to localhost in dev)';
  }
  try {
    const u = new URL(apiUrl.trim());
    const host = u.hostname.toLowerCase();
    if (host === 'localhost' || host === '127.0.0.1' || host === '0.0.0.0') {
      return `localhost (${u.origin})`;
    }
    return `deployed host (${u.origin})`;
  } catch {
    return `invalid URL: ${apiUrl}`;
  }
}

function findRepoRoot(startDir: string): string {
  let curr = path.resolve(startDir);
  while (curr !== path.dirname(curr)) {
    if (fs.existsSync(path.join(curr, 'package.json')) && fs.existsSync(path.join(curr, 'apps'))) {
      return curr;
    }
    curr = path.dirname(curr);
  }
  return path.resolve(startDir, '../../..');
}

export function checkEnvMatch(): { match: boolean; apiRef: string; webRef: string } {
  const currentDir = path.dirname(fileURLToPath(import.meta.url));
  const rootDir = findRepoRoot(currentDir);

  const apiEnvPath = path.resolve(rootDir, 'apps/api/.env');
  const webEnvPath = path.resolve(rootDir, 'apps/web/.env');
  const webProdEnvPath = path.resolve(rootDir, 'apps/web/.env.production');

  const apiEnvContent = fs.existsSync(apiEnvPath) ? fs.readFileSync(apiEnvPath, 'utf8') : '';
  const webEnvContent = fs.existsSync(webEnvPath) ? fs.readFileSync(webEnvPath, 'utf8') : '';
  const webProdEnvContent = fs.existsSync(webProdEnvPath) ? fs.readFileSync(webProdEnvPath, 'utf8') : null;

  const apiSupabaseUrl = parseEnvValue(apiEnvContent, 'SUPABASE_URL');
  const webSupabaseUrl = parseEnvValue(webEnvContent, 'VITE_SUPABASE_URL');
  const webApiUrl = parseEnvValue(webEnvContent, 'VITE_API_URL');

  const apiRef = extractProjectRef(apiSupabaseUrl);
  const webRef = extractProjectRef(webSupabaseUrl);

  const match = Boolean(apiRef && webRef && apiRef !== '(not set)' && apiRef === webRef);

  console.log('=== VoltFlow Environment Match Diagnostic ===');
  console.log(`API Supabase Ref     (apps/api/.env):     ${apiRef}`);
  console.log(`Web Supabase Ref     (apps/web/.env):     ${webRef}`);

  if (webProdEnvContent !== null) {
    const webProdSupabaseUrl = parseEnvValue(webProdEnvContent, 'VITE_SUPABASE_URL');
    const webProdRef = extractProjectRef(webProdSupabaseUrl);
    console.log(`Web Prod Supabase Ref (.env.production):   ${webProdRef}`);
  }

  console.log(`Supabase Project Ref Status:             ${match ? 'MATCH' : 'MISMATCH'}`);
  console.log(`Web API Target (VITE_API_URL):           ${classifyApiUrl(webApiUrl)}`);
  console.log('============================================');

  return { match, apiRef, webRef };
}

// Execute directly if run via CLI
const isDirectRun = process.argv[1] && (
  process.argv[1].endsWith('check-env-match.ts') ||
  process.argv[1].endsWith('check-env-match.js')
);

if (isDirectRun) {
  const result = checkEnvMatch();
  if (!result.match) {
    process.exitCode = 1;
  }
}
