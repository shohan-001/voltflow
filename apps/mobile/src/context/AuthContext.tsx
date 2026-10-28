import React, { createContext, useContext, useEffect, useState } from 'react';
import { UserProfile } from '@smartmeter/shared';
import {
  clearStoredTokens,
  getStoredAccessToken,
  mobileApi,
  setStoredTokens,
} from '../api/mobileApi';

interface AuthContextValue {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isLoading: boolean;
  login: (email: string, pass: string) => Promise<void>;
  register: (email: string, pass: string, fullName: string, role?: 'admin' | 'user') => Promise<void>;
  logout: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  useEffect(() => {
    async function loadAuth() {
      try {
        const token = await getStoredAccessToken();
        if (token) {
          const profile = await mobileApi.auth.me();
          setUser(profile);
        } else {
          // If in mock mode, provide default student session
          const profile = await mobileApi.auth.me();
          setUser(profile);
        }
      } catch (e) {
        console.warn('Failed to restore session:', e);
        setUser(null);
      } finally {
        setIsLoading(false);
      }
    }
    loadAuth();
  }, []);

  const login = async (email: string, pass: string) => {
    setIsLoading(true);
    try {
      const res = await mobileApi.auth.login({ email, password: pass });
      await setStoredTokens(res.tokens.accessToken, res.tokens.refreshToken);
      setUser(res.user);
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (email: string, pass: string, fullName: string, role?: 'admin' | 'user') => {
    setIsLoading(true);
    try {
      const res = await mobileApi.auth.register({ email, password: pass, fullName, role });
      await setStoredTokens(res.tokens.accessToken, res.tokens.refreshToken);
      setUser(res.user);
    } finally {
      setIsLoading(false);
    }
  };

  const logout = async () => {
    await clearStoredTokens();
    setUser(null);
  };

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated: Boolean(user),
        isAdmin: user?.role === 'admin',
        isLoading,
        login,
        register,
        logout,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth() {
  const context = useContext(AuthContext);
  if (!context) {
    throw new Error('useAuth must be used within an AuthProvider');
  }
  return context;
}
