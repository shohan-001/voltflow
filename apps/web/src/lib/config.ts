/**
 * Environment & Runtime Configuration
 *
 * NOTE: VITE_USE_MOCK now defaults to FALSE (connects to real Fastify & Supabase).
 * Mock mode is active only when VITE_USE_MOCK is explicitly set to 'true' AND
 * we are running a development build (import.meta.env.DEV). In production builds
 * Vite dead-code-eliminates the mock/preview paths entirely.
 *
 * The service role key must NEVER appear in apps/web. Only the publishable anon key is used.
 */

/**
 * Preview mode: in-memory mock session for local UI review. Dev builds only.
 * Enabled only when running in development AND VITE_DEV_PREVIEW === 'true'.
 * Never writes to localStorage or sessionStorage.
 */
export const IS_PREVIEW_MODE: boolean =
  import.meta.env.DEV && import.meta.env.VITE_DEV_PREVIEW === 'true';

/**
 * Mock mode: MSW + fake WebSocket stream for standalone browser demos. Dev builds only.
 */
export const IS_MOCK_MODE: boolean =
  import.meta.env.DEV && (import.meta.env.VITE_USE_MOCK === 'true' || IS_PREVIEW_MODE);

export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL || '';
export const SUPABASE_ANON_KEY: string = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const API_BASE_URL: string = IS_MOCK_MODE
  ? ''
  : (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:4000' : ''));

export const WS_BASE_URL: string = IS_MOCK_MODE
  ? ''
  : (import.meta.env.VITE_WS_URL || (import.meta.env.DEV ? 'ws://localhost:4000/api/v1/ws' : ''));

export const APP_BUILD_COMMIT: string =
  (import.meta.env.VITE_GIT_COMMIT || 'unknown').trim() || 'unknown';
