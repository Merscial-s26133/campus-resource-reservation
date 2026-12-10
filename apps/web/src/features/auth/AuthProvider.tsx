// Session (Supabase Auth) + profile (GET /me) + theme preference (FR-03, FR-05).
import type { Session } from '@supabase/supabase-js';
import { useQuery, useQueryClient } from '@tanstack/react-query';
import { createContext, useCallback, useContext, useEffect, useMemo, useState, type ReactNode } from 'react';
import { api } from '../../lib/apiClient';
import { supabase } from '../../lib/supabaseClient';
import type { Me, Theme } from '../../lib/types';

interface AuthState {
  session: Session | null;
  me: Me | undefined;
  /** True until the session (and the profile, when signed in) is known. */
  loading: boolean;
  meError: unknown;
  signOut: () => Promise<void>;
  refreshMe: () => Promise<unknown>;
}

const AuthContext = createContext<AuthState | null>(null);

export function applyTheme(theme: Theme) {
  try {
    localStorage.setItem('theme', theme);
  } catch {
    /* storage may be unavailable */
  }
  const dark =
    theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches);
  document.documentElement.classList.toggle('dark', dark);
}

export function AuthProvider({ children }: { children: ReactNode }) {
  const queryClient = useQueryClient();
  const [session, setSession] = useState<Session | null>(null);
  const [sessionLoaded, setSessionLoaded] = useState(false);

  useEffect(() => {
    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setSessionLoaded(true);
    });
    const { data } = supabase.auth.onAuthStateChange((_event, next) => {
      setSession(next);
      setSessionLoaded(true);
    });
    return () => {
      mounted = false;
      data.subscription.unsubscribe();
    };
  }, []);

  const userId = session?.user.id;
  const meQuery = useQuery({
    queryKey: ['me', userId],
    queryFn: () => api.get<Me>('/api/v1/me'),
    enabled: !!userId,
    staleTime: 60_000,
    retry: 2,
  });

  useEffect(() => {
    if (meQuery.data) applyTheme(meQuery.data.theme);
  }, [meQuery.data]);

  const signOut = useCallback(async () => {
    await supabase.auth.signOut();
    queryClient.clear();
  }, [queryClient]);

  const value = useMemo<AuthState>(
    () => ({
      session,
      me: meQuery.data,
      loading: !sessionLoaded || (!!userId && meQuery.isPending),
      meError: meQuery.error,
      signOut,
      refreshMe: () => meQuery.refetch(),
    }),
    [session, sessionLoaded, userId, meQuery, signOut],
  );

  return <AuthContext.Provider value={value}>{children}</AuthContext.Provider>;
}

export function useAuth(): AuthState {
  const ctx = useContext(AuthContext);
  if (!ctx) throw new Error('useAuth must be used inside AuthProvider');
  return ctx;
}

export const isStaff = (me: Me | undefined) => me?.role === 'manager' || me?.role === 'admin';
export const isAdmin = (me: Me | undefined) => me?.role === 'admin';
