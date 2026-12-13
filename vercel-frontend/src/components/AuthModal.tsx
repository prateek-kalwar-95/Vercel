import React, { useEffect, useState } from 'react';
import { AlertCircle, CheckCircle2, X } from 'lucide-react';
import { useAuth } from '../context/AuthContext';
import { Button } from './ui/Button';
import { Input } from './ui/Input';

export function AuthModal() {
  const {
    authModalOpen,
    authMode,
    isConfigured,
    openAuthModal,
    closeAuthModal,
    signInWithEmail,
    signUpWithEmail,
    signInWithGitHub,
  } = useAuth();

  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [fullName, setFullName] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [confirmationMsg, setConfirmationMsg] = useState<string | null>(null);

  useEffect(() => {
    if (!authModalOpen) return;
    setError(null);
    setConfirmationMsg(null);

    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !submitting) {
        closeAuthModal();
      }
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [authModalOpen, authMode, submitting, closeAuthModal]);

  if (!authModalOpen) return null;

  const isSignUp = authMode === 'signup';

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submitting) return;
    setSubmitting(true);
    setError(null);
    setConfirmationMsg(null);

    try {
      if (isSignUp) {
        const res = await signUpWithEmail(email.trim(), password, fullName.trim() || undefined);
        if (res.needsConfirmation) {
          setConfirmationMsg(
            'Account created! Check your email inbox to confirm your address before signing in.'
          );
        }
      } else {
        await signInWithEmail(email.trim(), password);
      }
    } catch (err: any) {
      setError(err.message || 'Authentication failed.');
    } finally {
      setSubmitting(false);
    }
  };

  const handleGitHub = async () => {
    setError(null);
    try {
      await signInWithGitHub();
    } catch (err: any) {
      setError(err.message || 'GitHub sign-in failed.');
    }
  };

  return (
    <div
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-black/75 backdrop-blur-sm"
      role="dialog"
      aria-modal="true"
      aria-labelledby="auth-modal-title"
      onClick={() => !submitting && closeAuthModal()}
    >
      <div
        className="w-full max-w-[420px] rounded-[10px] border border-[#292929] bg-[#111111] shadow-2xl overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="p-5 sm:p-6 space-y-5">
          <div className="flex items-start justify-between gap-4">
            <div className="space-y-1">
              <h2
                id="auth-modal-title"
                className="text-[18px] font-semibold tracking-[-0.015em] text-[#FAFAFA]"
              >
                {isSignUp ? 'Create a Pushport account' : 'Sign in to Pushport'}
              </h2>
              <p className="text-[13px] text-[#A1A1AA]">
                Keep deployments forever, use Instant Rollback, Promote, and Assign Domains.
              </p>
            </div>
            <button
              type="button"
              onClick={closeAuthModal}
              disabled={submitting}
              aria-label="Close modal"
              className="p-1.5 rounded-[6px] text-[#85858D] hover:text-[#FAFAFA] hover:bg-[#1C1C1C] transition-colors"
            >
              <X className="h-4 w-4" />
            </button>
          </div>

          {!isConfigured && (
            <div className="flex items-start gap-2 rounded-[8px] border border-[#FBBF24]/25 bg-[#FBBF24]/10 p-3 text-[12px] text-[#FBBF24]">
              <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
              <span>
                Add <code>REACT_APP_SUPABASE_ANON_KEY</code> to <code>vercel-frontend/.env</code>{' '}
                and rebuild to enable login.
              </span>
            </div>
          )}

          {/* GitHub OAuth */}
          <Button
            type="button"
            variant="outline"
            onClick={() => void handleGitHub()}
            disabled={!isConfigured || submitting}
            className="w-full h-10 gap-2.5"
          >
            <svg width="16" height="16" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
              <path
                fillRule="evenodd"
                clipRule="evenodd"
                d="M12 2C6.477 2 2 6.484 2 12.017c0 4.425 2.865 8.18 6.839 9.504.5.092.682-.217.682-.483 0-.237-.008-.868-.013-1.703-2.782.605-3.369-1.343-3.369-1.343-.454-1.158-1.11-1.466-1.11-1.466-.908-.62.069-.608.069-.608 1.003.07 1.53 1.032 1.53 1.032.892 1.53 2.341 1.088 2.91.832.092-.647.35-1.088.636-1.338-2.22-.253-4.555-1.113-4.555-4.951 0-1.093.39-1.988 1.029-2.688-.103-.253-.446-1.272.098-2.65 0 0 .84-.27 2.75 1.026A9.564 9.564 0 0112 6.844c.85.004 1.705.115 2.504.337 1.909-1.296 2.747-1.027 2.747-1.027.546 1.379.202 2.398.1 2.651.64.7 1.028 1.595 1.028 2.688 0 3.848-2.339 4.695-4.566 4.943.359.309.678.92.678 1.855 0 1.338-.012 2.419-.012 2.747 0 .268.18.58.688.482A10.019 10.019 0 0022 12.017C22 6.484 17.522 2 12 2z"
              />
            </svg>
            <span>Continue with GitHub</span>
          </Button>

          <div className="relative flex items-center">
            <div className="flex-1 border-t border-[#292929]" />
            <span className="px-3 text-[11px] uppercase tracking-wider text-[#85858D]">or</span>
            <div className="flex-1 border-t border-[#292929]" />
          </div>

          <form onSubmit={handleSubmit} className="space-y-3.5">
            {isSignUp && (
              <div className="space-y-1.5">
                <label htmlFor="auth-name" className="block text-[13px] font-medium text-[#FAFAFA]">
                  Name
                </label>
                <Input
                  id="auth-name"
                  type="text"
                  placeholder="Prateek Kalwar"
                  value={fullName}
                  onChange={(e) => setFullName(e.target.value)}
                />
              </div>
            )}

            <div className="space-y-1.5">
              <label htmlFor="auth-email" className="block text-[13px] font-medium text-[#FAFAFA]">
                Email
              </label>
              <Input
                id="auth-email"
                type="email"
                placeholder="you@example.com"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                required
              />
            </div>

            <div className="space-y-1.5">
              <label
                htmlFor="auth-password"
                className="block text-[13px] font-medium text-[#FAFAFA]"
              >
                Password
              </label>
              <Input
                id="auth-password"
                type="password"
                placeholder="At least 6 characters"
                minLength={6}
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                required
              />
            </div>

            {error && (
              <div className="flex items-start gap-2 rounded-[8px] border border-[#F87171]/30 bg-[#F87171]/10 p-3 text-[12px] text-[#F87171]">
                <AlertCircle className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{error}</span>
              </div>
            )}

            {confirmationMsg && (
              <div className="flex items-start gap-2 rounded-[8px] border border-[#4ADE80]/30 bg-[#4ADE80]/10 p-3 text-[12px] text-[#4ADE80]">
                <CheckCircle2 className="h-4 w-4 shrink-0 mt-0.5" />
                <span>{confirmationMsg}</span>
              </div>
            )}

            <Button
              type="submit"
              variant="primary"
              isLoading={submitting}
              disabled={!isConfigured || submitting}
              className="w-full h-10"
            >
              {isSignUp ? 'Create account' : 'Sign in'}
            </Button>
          </form>

          <div className="pt-1 text-center text-[13px] text-[#A1A1AA]">
            {isSignUp ? (
              <>
                Already have an account?{' '}
                <button
                  type="button"
                  onClick={() => openAuthModal('signin')}
                  className="text-[#FAFAFA] hover:underline font-medium"
                >
                  Sign in
                </button>
              </>
            ) : (
              <>
                Don&apos;t have an account?{' '}
                <button
                  type="button"
                  onClick={() => openAuthModal('signup')}
                  className="text-[#FAFAFA] hover:underline font-medium"
                >
                  Sign up
                </button>
              </>
            )}
          </div>
        </div>
      </div>
    </div>
  );
}
