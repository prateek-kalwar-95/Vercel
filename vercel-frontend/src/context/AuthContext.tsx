import React, { createContext, useCallback, useContext, useEffect, useState } from 'react';
import type { Session, User } from '@supabase/supabase-js';
import { isSupabaseConfigured, supabase } from '../lib/supabase';
import {
  connectGitHubToken,
  disconnectGitHubAccount,
  fetchCloudDeployments,
  fetchGitHubStatus,
} from '../lib/deploymentApi';
import { useStore } from '../store/useStore';
import { useToast } from '../store/useToast';

export type AuthMode = 'signin' | 'signup';

interface AuthContextValue {
  user: User | null;
  session: Session | null;
  isLoading: boolean;
  isConfigured: boolean;
  githubConnected: boolean;
  githubUsername: string | null;
  authModalOpen: boolean;
  authMode: AuthMode;
  openAuthModal: (mode?: AuthMode) => void;
  closeAuthModal: () => void;
  signInWithEmail: (email: string, password: string) => Promise<void>;
  signUpWithEmail: (
    email: string,
    password: string,
    fullName?: string
  ) => Promise<{ needsConfirmation: boolean }>;
  signInWithGitHub: () => Promise<void>;
  connectGitHub: () => Promise<void>;
  disconnectGitHub: () => Promise<void>;
  refreshGitHubStatus: () => Promise<void>;
  signOut: () => Promise<void>;
}

const AuthContext = createContext<AuthContextValue | null>(null);

export function AuthProvider({ children }: { children: React.ReactNode }) {
  const [user, setUser] = useState<User | null>(null);
  const [session, setSession] = useState<Session | null>(null);
  const [isLoading, setIsLoading] = useState<boolean>(Boolean(supabase));
  const [githubConnected, setGithubConnected] = useState(false);
  const [githubUsername, setGithubUsername] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('signin');

  const showToast = useToast((state) => state.showToast);

  const syncUserSessionData = useCallback(async (nextSession: Session) => {
    const accessToken = nextSession.access_token;

    // 1. If OAuth redirect returned a fresh GitHub provider_token, persist it on backend
    if (nextSession.provider_token) {
      try {
        const ghConn = await connectGitHubToken(nextSession.provider_token, accessToken);
        setGithubConnected(Boolean(ghConn.connected));
        setGithubUsername(ghConn.username || null);
      } catch {
        // Fallback to status check below
      }
    } else {
      try {
        const status = await fetchGitHubStatus(accessToken);
        setGithubConnected(Boolean(status.connected));
        setGithubUsername(status.username || null);
      } catch {
        setGithubConnected(false);
        setGithubUsername(null);
      }
    }

    // 2. Load cloud deployments
    try {
      const { deployments, activeByAlias } = await fetchCloudDeployments(accessToken);
      useStore.getState().syncCloudDeployments(deployments, activeByAlias);
    } catch {
      // Backend might be unreachable temporarily; keep local state intact
    }
  }, []);

  useEffect(() => {
    if (!supabase) {
      setIsLoading(false);
      return;
    }

    let mounted = true;
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      setIsLoading(false);
      if (data.session) {
        void syncUserSessionData(data.session);
      }
    });

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      if (nextSession) {
        void syncUserSessionData(nextSession);
      } else {
        setGithubConnected(false);
        setGithubUsername(null);
      }
    });

    return () => {
      mounted = false;
      listener.subscription.unsubscribe();
    };
  }, [syncUserSessionData]);

  const openAuthModal = useCallback((mode: AuthMode = 'signin') => {
    setAuthMode(mode);
    setAuthModalOpen(true);
  }, []);

  const closeAuthModal = useCallback(() => {
    setAuthModalOpen(false);
  }, []);

  const signInWithEmail = useCallback(
    async (email: string, password: string) => {
      if (!supabase) {
        throw new Error('Supabase is not configured yet (missing REACT_APP_SUPABASE_ANON_KEY).');
      }
      const { error } = await supabase.auth.signInWithPassword({ email, password });
      if (error) throw error;
      showToast('Signed in successfully', 'success');
      setAuthModalOpen(false);
    },
    [showToast]
  );

  const signUpWithEmail = useCallback(
    async (email: string, password: string, fullName?: string) => {
      if (!supabase) {
        throw new Error('Supabase is not configured yet (missing REACT_APP_SUPABASE_ANON_KEY).');
      }
      const { data, error } = await supabase.auth.signUp({
        email,
        password,
        options: {
          data: fullName ? { full_name: fullName } : undefined,
        },
      });
      if (error) throw error;

      const needsConfirmation = !data.session;
      if (!needsConfirmation) {
        showToast('Account created & signed in', 'success');
        setAuthModalOpen(false);
      }
      return { needsConfirmation };
    },
    [showToast]
  );

  const startGitHubOAuth = useCallback(async () => {
    if (!supabase) {
      throw new Error('Supabase is not configured yet (missing REACT_APP_SUPABASE_ANON_KEY).');
    }
    const { error } = await supabase.auth.signInWithOAuth({
      provider: 'github',
      options: {
        redirectTo: window.location.origin,
        scopes: 'repo read:user user:email',
      },
    });
    if (error) throw error;
  }, []);

  const signInWithGitHub = useCallback(async () => {
    await startGitHubOAuth();
  }, [startGitHubOAuth]);

  const connectGitHub = useCallback(async () => {
    if (!supabase) {
      showToast('Configure Supabase first to connect GitHub', 'error');
      return;
    }

    // If signed in via email, try linking GitHub identity first; fallback to OAuth sign-in
    if (user && typeof supabase.auth.linkIdentity === 'function') {
      const { error } = await supabase.auth.linkIdentity({
        provider: 'github',
        options: {
          redirectTo: window.location.origin,
          scopes: 'repo read:user user:email',
        },
      });
      if (!error) return;
    }

    await startGitHubOAuth();
  }, [user, startGitHubOAuth, showToast]);

  const disconnectGitHub = useCallback(async () => {
    await disconnectGitHubAccount();
    setGithubConnected(false);
    setGithubUsername(null);
    showToast('Disconnected GitHub repository access', 'info');
  }, [showToast]);

  const refreshGitHubStatus = useCallback(async () => {
    if (!session?.access_token) {
      setGithubConnected(false);
      setGithubUsername(null);
      return;
    }
    const status = await fetchGitHubStatus(session.access_token);
    setGithubConnected(Boolean(status.connected));
    setGithubUsername(status.username || null);
  }, [session?.access_token]);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    setGithubConnected(false);
    setGithubUsername(null);
    useStore.getState().clearOwnedDeployments();
    showToast('Signed out', 'info');
  }, [showToast]);

  return (
    <AuthContext.Provider
      value={{
        user,
        session,
        isLoading,
        isConfigured: isSupabaseConfigured,
        githubConnected,
        githubUsername,
        authModalOpen,
        authMode,
        openAuthModal,
        closeAuthModal,
        signInWithEmail,
        signUpWithEmail,
        signInWithGitHub,
        connectGitHub,
        disconnectGitHub,
        refreshGitHubStatus,
        signOut,
      }}
    >
      {children}
    </AuthContext.Provider>
  );
}

export function useAuth(): AuthContextValue {
  const ctx = useContext(AuthContext);
  if (!ctx) {
    throw new Error('useAuth must be used inside AuthProvider');
  }
  return ctx;
}
