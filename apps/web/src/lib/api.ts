import { createApiClient } from '@smartmeter/shared';

const isMock = import.meta.env.VITE_USE_MOCK === 'true';
const baseUrl = isMock ? '' : import.meta.env.VITE_API_URL || 'http://localhost:4000';

export const api = createApiClient({
  baseUrl,
  getAccessToken: () => localStorage.getItem('access_token'),
  getRefreshToken: () => localStorage.getItem('refresh_token'),
  onTokensRefreshed: (tokens) => {
    localStorage.setItem('access_token', tokens.accessToken);
    localStorage.setItem('refresh_token', tokens.refreshToken);
  },
  onUnauthorized: () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('smart_meter_user');
    // Notify application
    window.dispatchEvent(new Event('auth:unauthorized'));
  },
});
