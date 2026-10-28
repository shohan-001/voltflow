import { createApiClient } from '@smartmeter/shared';
import { API_BASE_URL } from './config';

export const api = createApiClient({
  baseUrl: API_BASE_URL,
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
