import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
import { Session, User } from '@supabase/supabase-js';
import { supabase as defaultSupabase } from '../lib/supabase';
import { resetAuthRetryState } from '../lib/api';
import { IS_PREVIEW_MODE } from '../lib/config';

export const LEGACY_AUTH_KEYS = ['access_token', 'refresh_token', 'smart_meter_user'];

export function purgeLegacyAuthKeys(): void {
  if (typeof window === 'undefined' || !window.localStorage) return;
  for (const key of LEGACY_AUTH_KEYS) {
    try {
      localStorage.removeItem(key);
    } catch {}
  }
}

// Purge on module evaluation
purgeLegacyAuthKeys();

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  isAuthenticated: boolean;
  isAdmin: boolean;
  isLoading: boolean;
  signInWithPassword: (email: string, pass: string) => Promise<{ error: Error | null }>;
  signOut: () => Promise<void>;
  login: (email: string, pass: string) => Promise<void>;
  logout: () => void;
  loginAsPreview?: (asAdmin?: boolean) => void;
}

const AuthContext = createContext<AuthContextValue | undefined>(undefined);

export function AuthProvider({
  children,
  supabaseClient = defaultSupabase,
}: {
  children: React.ReactNode;
  supabaseClient?: typeof defaultSupabase;
}) {
  const [session, setSession] = useState<Session | null>(null);
  const [user, setUser] = useState<User | null>(null);
  const [isAdmin, setIsAdmin] = useState<boolean>(false);
  const [isLoading, setIsLoading] = useState<boolean>(true);

  const adminFetchedUserIdRef = useRef<string | null>(null);
  const currentUserIdRef = useRef<string | null>(null);

  // 1. Initial Session Load & auth subscription
  useEffect(() => {
    let isCancelled = false;
    purgeLegacyAuthKeys();

    if (IS_PREVIEW_MODE) {
      const previewUser: User = {
        id: '3c19b884-21f4-432a-8804-0692f891b209',
        app_metadata: { provider: 'email' },
        user_metadata: { full_name: 'Dr. Senaka Bandara (Admin)' },
        aud: 'authenticated',
        created_at: new Date().toISOString(),
        email: 'admin@smartmeter.ceb.lk',
        role: 'authenticated',
      };
      const previewSession: Session = {
        access_token: 'mock_preview_token',
        refresh_token: 'mock_preview_refresh_token',
        expires_in: 3600,
        token_type: 'bearer',
        user: previewUser,
      };
      setSession(previewSession);
      setUser(previewUser);
      setIsAdmin(true);
      setIsLoading(false);
      adminFetchedUserIdRef.current = previewUser.id;
      currentUserIdRef.current = previewUser.id;
      return;
    }

    // Initial session load
    supabaseClient.auth
      .getSession()
      .then(async ({ data: { session: initialSession } }) => {
        if (isCancelled) return;
        setSession(initialSession);
        setUser(initialSession?.user ?? null);
        currentUserIdRef.current = initialSession?.user?.id ?? null;

        if (initialSession?.user) {
          try {
            const { data, error } = await supabaseClient
              .from('profiles')
              .select('is_admin')
              .eq('id', initialSession.user.id)
              .single();

            if (!isCancelled) {
              setIsAdmin(!error && Boolean(data?.is_admin));
              adminFetchedUserIdRef.current = initialSession.user.id;
            }
          } catch {
            if (!isCancelled) {
              setIsAdmin(false);
              adminFetchedUserIdRef.current = initialSession.user.id;
            }
          }
        } else {
          setIsAdmin(false);
        }

        if (!isCancelled) {
          setIsLoading(false);
        }
      })
      .catch(() => {
        if (!isCancelled) {
          setIsLoading(false);
        }
      });

    // 2. Auth State Change Listener
    // CRITICAL: The onAuthStateChange callback must be strictly synchronous and must NOT
    // await or call any other supabase method inside it (to prevent auth lock deadlocks).
    const {
      data: { subscription },
    } = supabaseClient.auth.onAuthStateChange((event, newSession) => {
      setSession(newSession);
      setUser(newSession?.user ?? null);

      const newUserId = newSession?.user?.id ?? null;
      if (currentUserIdRef.current && newUserId && currentUserIdRef.current !== newUserId) {
        // Account switching: user changed, do NOT reuse previous user's active device
        try {
          localStorage.removeItem('smart_meter_active_device_id');
        } catch {}
      }
      currentUserIdRef.current = newUserId;

      if (event === 'SIGNED_IN' || event === 'TOKEN_REFRESHED') {
        resetAuthRetryState();
      }
      if (event === 'SIGNED_OUT' || !newSession?.user) {
        setIsAdmin(false);
        adminFetchedUserIdRef.current = null;
        try {
          localStorage.removeItem('smart_meter_active_device_id');
        } catch {}
      }
    });

    return () => {
      isCancelled = true;
      subscription.unsubscribe();
    };
  }, [supabaseClient]);

  // 3. Admin status lookup outside auth callback, keyed on user?.id
  useEffect(() => {
    const userId = user?.id;
    if (!userId) {
      setIsAdmin(false);
      adminFetchedUserIdRef.current = null;
      return;
    }

    if (adminFetchedUserIdRef.current === userId) {
      return;
    }

    let isCancelled = false;

    // Execute outside the auth callback on a fresh macrotask
    const timer = setTimeout(async () => {
      try {
        const { data, error } = await supabaseClient
          .from('profiles')
          .select('is_admin')
          .eq('id', userId)
          .single();

        if (!isCancelled) {
          setIsAdmin(!error && Boolean(data?.is_admin));
          adminFetchedUserIdRef.current = userId;
        }
      } catch {
        if (!isCancelled) {
          setIsAdmin(false);
          adminFetchedUserIdRef.current = userId;
        }
      }
    }, 0);

    return () => {
      isCancelled = true;
      clearTimeout(timer);
    };
  }, [user?.id, supabaseClient]);

  // signInWithPassword must NOT toggle the global isLoading (the login form tracks its own spinner)
  const signInWithPassword = async (email: string, pass: string) => {
    try {
      const { data, error } = await supabaseClient.auth.signInWithPassword({
        email,
        password: pass,
      });
      if (error) {
        return { error };
      }
      if (data.user?.id && user?.id && user.id !== data.user.id) {
        try {
          localStorage.removeItem('smart_meter_active_device_id');
        } catch {}
      }
      setSession(data.session);
      setUser(data.user);
      currentUserIdRef.current = data.user?.id ?? null;
      return { error: null };
    } catch (err: unknown) {
      return { error: err instanceof Error ? err : new Error(String(err)) };
    }
  };

  const signOut = useCallback(async () => {
    try {
      await supabaseClient.auth.signOut();
    } catch {}
    setSession(null);
    setUser(null);
    setIsAdmin(false);
    adminFetchedUserIdRef.current = null;
    currentUserIdRef.current = null;
    try {
      localStorage.removeItem('smart_meter_active_device_id');
    } catch {}
    purgeLegacyAuthKeys();
  }, [supabaseClient]);

  const loginAsPreview = import.meta.env.DEV ? (asAdmin = true) => {
    const previewUser: User = {
      id: asAdmin ? '3c19b884-21f4-432a-8804-0692f891b209' : '7b284e31-9a72-4d51-8e5b-30234a5d841b',
      app_metadata: { provider: 'email' },
      user_metadata: { full_name: asAdmin ? 'Dr. Senaka Bandara (Admin)' : 'Kasun Perera' },
      aud: 'authenticated',
      created_at: new Date().toISOString(),
      email: asAdmin ? 'admin@smartmeter.ceb.lk' : 'student@university.ac.lk',
      role: 'authenticated',
    };
    const previewSession: Session = {
      access_token: 'mock_preview_token',
      refresh_token: 'mock_preview_refresh_token',
      expires_in: 3600,
      token_type: 'bearer',
      user: previewUser,
    };
    setSession(previewSession);
    setUser(previewUser);
    setIsAdmin(asAdmin);
    setIsLoading(false);
    adminFetchedUserIdRef.current = previewUser.id;
    currentUserIdRef.current = previewUser.id;
  } : undefined;

  const login = async (email: string, pass: string) => {
    const { error } = await signInWithPassword(email, pass);
    if (error) {
      throw error;
    }
  };

  const logout = useCallback(() => {
    signOut().catch(() => {});
  }, [signOut]);

  const isAuthenticated = Boolean(session?.user);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        isAuthenticated,
        isAdmin,
        isLoading,
        signInWithPassword,
        signOut,
        login,
        logout,
        loginAsPreview,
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
