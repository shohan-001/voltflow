/**
 * Environment & Runtime Configuration
 *
 * NOTE: VITE_USE_MOCK now defaults to FALSE (connects to real Fastify & Supabase).
 * Mock mode is active only when VITE_USE_MOCK is explicitly set to 'true'.
 *
 * The service role key must NEVER appear in apps/web. Only the publishable anon key is used.
 */

export const IS_MOCK_MODE: boolean = import.meta.env.VITE_USE_MOCK === 'true';

export const SUPABASE_URL: string = import.meta.env.VITE_SUPABASE_URL || '';
export const SUPABASE_ANON_KEY: string = import.meta.env.VITE_SUPABASE_ANON_KEY || '';

export const API_BASE_URL: string = IS_MOCK_MODE
  ? ''
  : (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:4000' : ''));

export const WS_BASE_URL: string = IS_MOCK_MODE
  ? ''
  : (import.meta.env.VITE_WS_URL || (import.meta.env.DEV ? 'ws://localhost:4000/api/v1/ws' : ''));
