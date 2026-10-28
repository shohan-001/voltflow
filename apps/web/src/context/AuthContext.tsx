import React, { createContext, useContext, useEffect, useState } from 'react';
import { UserProfile } from '@smartmeter/shared';
import { api } from '../lib/api';
import { IS_MOCK_MODE } from '../lib/config';

interface AuthContextValue {
  user: UserProfile | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isLoading: boolean;
  login: (email: string, pass: string) => Promise<void>;
  register: (email: string, pass: string, fullName: string, role?: 'admin' | 'user') => Promise<void>;
  logout: () => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<UserProfile | null>(() => {
    const saved = localStorage.getItem('smart_meter_user');
    if (saved) {
      try {
        return JSON.parse(saved);
      } catch {
        return null;
      }
    }
    // Default demo user if in mock mode and no tokens set yet
    if (IS_MOCK_MODE && !localStorage.getItem('access_token')) {
      return {
        id: '7b284e31-9a72-4d51-8e5b-30234a5d841b',
        email: 'student@university.ac.lk',
        fullName: 'Kasun Perera',
        role: 'user',
        createdAt: '2026-10-01T00:00:00.000Z',
      };
    }
    return null;
  });

  const [isLoading, setIsLoading] = useState<boolean>(true);

  // Restore session
  useEffect(() => {
    async function initAuth() {
      const token = localStorage.getItem('access_token');
      if (token) {
        try {
          const profile = await api.auth.me();
          setUser(profile);
          localStorage.setItem('smart_meter_user', JSON.stringify(profile));
        } catch {
          // Token expired or invalid
          setUser(null);
          localStorage.removeItem('smart_meter_user');
          localStorage.removeItem('access_token');
          localStorage.removeItem('refresh_token');
        }
      }
      setIsLoading(false);
    }

    initAuth();

    // Listen for unauthorized events dispatched from ApiClient
    const handleUnauthorized = () => {
      setUser(null);
      localStorage.removeItem('smart_meter_user');
      localStorage.removeItem('access_token');
      localStorage.removeItem('refresh_token');
    };

    window.addEventListener('auth:unauthorized', handleUnauthorized);
    return () => window.removeEventListener('auth:unauthorized', handleUnauthorized);
  }, []);

  const login = async (email: string, pass: string) => {
    setIsLoading(true);
    try {
      const res = await api.auth.login({ email, password: pass });
      localStorage.setItem('access_token', res.tokens.accessToken);
      localStorage.setItem('refresh_token', res.tokens.refreshToken);
      localStorage.setItem('smart_meter_user', JSON.stringify(res.user));
      setUser(res.user);
    } finally {
      setIsLoading(false);
    }
  };

  const register = async (email: string, pass: string, fullName: string, role?: 'admin' | 'user') => {
    setIsLoading(true);
    try {
      const res = await api.auth.register({ email, password: pass, fullName, role });
      localStorage.setItem('access_token', res.tokens.accessToken);
      localStorage.setItem('refresh_token', res.tokens.refreshToken);
      localStorage.setItem('smart_meter_user', JSON.stringify(res.user));
      setUser(res.user);
    } finally {
      setIsLoading(false);
    }
  };

  const logout = () => {
    localStorage.removeItem('access_token');
    localStorage.removeItem('refresh_token');
    localStorage.removeItem('smart_meter_user');
    setUser(null);
  };

  const isAuthenticated = Boolean(user);
  const isAdmin = user?.role === 'admin';

  return (
    <AuthContext.Provider
      value={{
        user,
        isAuthenticated,
        isAdmin,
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
