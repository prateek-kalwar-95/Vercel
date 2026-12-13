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
            <div className="space-y-1.5">
              <div className="flex items-center gap-2.5">
                <img
                  src="/pushport-mark.svg"
                  alt=""
                  aria-hidden="true"
                  className="h-5 w-5 object-contain shrink-0"
                />
                <h2
                  id="auth-modal-title"
                  className="text-[18px] font-semibold tracking-[-0.015em] text-[#FAFAFA]"
                >
                  {isSignUp ? 'Create a PushPort account' : 'Sign in to PushPort'}
                </h2>
              </div>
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
