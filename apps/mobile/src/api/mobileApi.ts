import * as SecureStore from 'expo-secure-store';
import { createApiClient } from '@smartmeter/shared';
import { mobileMockApi } from './mobileMock';

const ACCESS_TOKEN_KEY = 'smartmeter_access_token';
const REFRESH_TOKEN_KEY = 'smartmeter_refresh_token';

export async function getStoredAccessToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(ACCESS_TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function getStoredRefreshToken(): Promise<string | null> {
  try {
    return await SecureStore.getItemAsync(REFRESH_TOKEN_KEY);
  } catch {
    return null;
  }
}

export async function setStoredTokens(accessToken: string, refreshToken: string): Promise<void> {
  try {
    await SecureStore.setItemAsync(ACCESS_TOKEN_KEY, accessToken);
    await SecureStore.setItemAsync(REFRESH_TOKEN_KEY, refreshToken);
  } catch (e) {
    console.warn('Failed to set secure tokens:', e);
  }
}

export async function clearStoredTokens(): Promise<void> {
  try {
    await SecureStore.deleteItemAsync(ACCESS_TOKEN_KEY);
    await SecureStore.deleteItemAsync(REFRESH_TOKEN_KEY);
  } catch (e) {
    console.warn('Failed to clear secure tokens:', e);
  }
}

// Config flag
export const isMobileMock = process.env.EXPO_PUBLIC_USE_MOCK !== 'false';
const backendUrl = process.env.EXPO_PUBLIC_API_URL || 'http://10.0.2.2:4000'; // 10.0.2.2 is Android host loopback

const realApiClient = createApiClient({
  baseUrl: backendUrl,
  getAccessToken: getStoredAccessToken,
  getRefreshToken: getStoredRefreshToken,
  onTokensRefreshed: async (tokens) => {
    await setStoredTokens(tokens.accessToken, tokens.refreshToken);
  },
  onUnauthorized: async () => {
    await clearStoredTokens();
  },
});

// If isMobileMock is true, use mobileMockApi; else realApiClient
export const mobileApi = isMobileMock ? mobileMockApi : realApiClient;
