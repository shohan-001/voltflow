import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import { buildApp } from './app';
import { loadEnv } from './config/env';

// Auto-load .env file if environment variables are not set in the shell
function autoLoadEnv(): void {
  const __filename = fileURLToPath(import.meta.url);
  const __dirname = path.dirname(__filename);
  const candidates = [
    path.resolve(process.cwd(), '.env'),
    path.resolve(__dirname, '../.env'),
    path.resolve(__dirname, '../../.env'),
  ];
  for (const envPath of candidates) {
    if (fs.existsSync(envPath)) {
      if (typeof (process as any).loadEnvFile === 'function') {
        try {
          (process as any).loadEnvFile(envPath);
          return;
        } catch {
          // fallback to manual parsing
        }
      }
      try {
        const content = fs.readFileSync(envPath, 'utf-8');
        for (const line of content.split(/\r?\n/)) {
          const trimmed = line.trim();
          if (!trimmed || trimmed.startsWith('#')) continue;
          const eqIdx = trimmed.indexOf('=');
          if (eqIdx === -1) continue;
          const key = trimmed.slice(0, eqIdx).trim();
          let val = trimmed.slice(eqIdx + 1).trim();
          if (
            (val.startsWith('"') && val.endsWith('"')) ||
            (val.startsWith("'") && val.endsWith("'"))
          ) {
            val = val.slice(1, -1);
          }
          if (process.env[key] === undefined) {
            process.env[key] = val;
          }
        }
        return;
      } catch {
        // continue
      }
    }
  }
}

autoLoadEnv();

let activeApp: any = null;

async function handleFatalProcessError(type: string, error: any) {
  const errMsg = error instanceof Error ? error.message : String(error);
  const errStack = error instanceof Error ? error.stack : undefined;

  if (activeApp?.log) {
    activeApp.log.fatal({ type, message: errMsg, stack: errStack }, 'Fatal unhandled process error; terminating');
  } else {
    console.error(`Fatal unhandled process error [${type}]:`, errMsg);
  }

  try {
    if (activeApp) {
      await Promise.race([
        activeApp.close(),
        new Promise((_, reject) => {
          const t = setTimeout(() => reject(new Error('Shutdown timeout (3s)')), 3000);
          if (t.unref) t.unref();
        }),
      ]);
    }
  } catch (closeErr) {
    // Ignore close error during emergency exit
  } finally {
    process.exit(1);
  }
}

process.on('uncaughtException', (err) => {
  handleFatalProcessError('uncaughtException', err);
});

process.on('unhandledRejection', (reason) => {
  handleFatalProcessError('unhandledRejection', reason);
});

async function main() {
  try {
    const env = loadEnv();
    const app = await buildApp({ env });
    activeApp = app;

    await app.listen({
      port: env.PORT,
      host: '0.0.0.0',
    });

    app.log.info(`VoltFlow API Server listening on http://0.0.0.0:${env.PORT} in ${env.NODE_ENV} mode`);

    const signals: NodeJS.Signals[] = ['SIGTERM', 'SIGINT'];
    for (const signal of signals) {
      process.on(signal, async () => {
        app.log.info({ signal }, 'Termination signal received; initiating graceful shutdown...');
        try {
          await app.close();
          app.log.info('Graceful shutdown completed successfully');
          process.exit(0);
        } catch (closeErr) {
          app.log.error({ err: closeErr }, 'Error during graceful shutdown');
          process.exit(1);
        }
      });
    }
  } catch (err) {
    console.error('Fatal error during VoltFlow API initialization:', err);
    process.exit(1);
  }
}

main();
