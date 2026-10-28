/**
 * Environment & Runtime Configuration
 *
 * Defaults to Mock Mode so static / cloud demo deployments (e.g. Vercel, Netlify)
 * run with fully functional in-browser MSW mocks and simulated WebSocket streams
 * out of the box, without requiring manual environment variable configuration.
 *
 * Set VITE_USE_MOCK=false to connect to a real Fastify backend and live WebSocket gateway.
 */
export const IS_MOCK_MODE: boolean = import.meta.env.VITE_USE_MOCK !== 'false';

export const API_BASE_URL: string = IS_MOCK_MODE
  ? ''
  : (import.meta.env.VITE_API_URL || (import.meta.env.DEV ? 'http://localhost:4000' : ''));

export const WS_BASE_URL: string = IS_MOCK_MODE
  ? ''
  : (import.meta.env.VITE_WS_URL || (import.meta.env.DEV ? 'ws://localhost:4000/api/v1/ws' : ''));
