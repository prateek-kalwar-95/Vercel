import React, { createContext, useCallback, useContext, useEffect, useRef, useState } from 'react';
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
  githubAvatarUrl: string | null;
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
  const [githubAvatarUrl, setGithubAvatarUrl] = useState<string | null>(null);
  const [authModalOpen, setAuthModalOpen] = useState(false);
  const [authMode, setAuthMode] = useState<AuthMode>('signin');

  const syncQueueRef = useRef<Promise<void>>(Promise.resolve());
  const lastProviderTokenRef = useRef<string | null>(null);
  const showToast = useToast((state) => state.showToast);

  const syncUserSessionData = useCallback(
    (nextSession: Session) => {
      syncQueueRef.current = syncQueueRef.current.then(async () => {
        const accessToken = nextSession.access_token;
        const providerToken = nextSession.provider_token;

        if (providerToken && providerToken !== lastProviderTokenRef.current) {
          lastProviderTokenRef.current = providerToken;
          try {
            const ghConn = await connectGitHubToken(providerToken, accessToken);
            setGithubConnected(Boolean(ghConn.connected));
            setGithubUsername(ghConn.username || null);
            setGithubAvatarUrl(ghConn.avatarUrl || null);
          } catch (err: any) {
            lastProviderTokenRef.current = null;
            showToast(
              err?.message || 'GitHub authorized, but backend failed to save GitHub token.',
              'error'
            );
          }
        } else if (!lastProviderTokenRef.current) {
          try {
            const status = await fetchGitHubStatus(accessToken);
            setGithubConnected(Boolean(status.connected));
            setGithubUsername(status.username || null);
            setGithubAvatarUrl(status.avatarUrl || null);
          } catch {
            // Keep current state if backend status call fails transiently
          }
        }

        try {
          const { deployments, activeByAlias } = await fetchCloudDeployments(accessToken);
          useStore.getState().syncCloudDeployments(deployments, activeByAlias);
        } catch {
          // Backend might be unreachable temporarily; keep local state intact
        }
      });
    },
    [showToast]
  );

  useEffect(() => {
    if (!supabase) {
      setIsLoading(false);
      return;
    }

    let mounted = true;

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      if (!mounted) return;
      setSession(nextSession);
      setUser(nextSession?.user ?? null);
      setIsLoading(false);

      if (nextSession) {
        syncUserSessionData(nextSession);
      } else {
        lastProviderTokenRef.current = null;
        setGithubConnected(false);
        setGithubUsername(null);
        setGithubAvatarUrl(null);
      }
    });

    // Ensure loading clears even if no auth event fires immediately
    supabase.auth.getSession().then(({ data }) => {
      if (!mounted) return;
      setSession(data.session);
      setUser(data.session?.user ?? null);
      setIsLoading(false);
      if (data.session) {
        syncUserSessionData(data.session);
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
    if (!user) {
      showToast('Sign in first to connect your GitHub account', 'info');
      setAuthMode('signin');
      setAuthModalOpen(true);
      return;
    }

    if (!supabase) {
      showToast('Configure Supabase first to connect GitHub', 'error');
      return;
    }

    if (typeof supabase.auth.linkIdentity === 'function') {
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
    lastProviderTokenRef.current = null;
    setGithubConnected(false);
    setGithubUsername(null);
    setGithubAvatarUrl(null);
    showToast('Disconnected GitHub repository access', 'info');
  }, [showToast]);

  const refreshGitHubStatus = useCallback(async () => {
    if (!session?.access_token) {
      setGithubConnected(false);
      setGithubUsername(null);
      setGithubAvatarUrl(null);
      return;
    }
    const status = await fetchGitHubStatus(session.access_token);
    setGithubConnected(Boolean(status.connected));
    setGithubUsername(status.username || null);
    setGithubAvatarUrl(status.avatarUrl || null);
  }, [session?.access_token]);

  const signOut = useCallback(async () => {
    if (!supabase) return;
    await supabase.auth.signOut();
    lastProviderTokenRef.current = null;
    setGithubConnected(false);
    setGithubUsername(null);
    setGithubAvatarUrl(null);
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
        githubAvatarUrl,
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
