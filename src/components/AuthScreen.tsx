import React, { useState } from 'react';
import { AlertCircle, CheckCircle2, MailCheck, RefreshCw } from 'lucide-react';
import { useFirebaseAuth } from '../contexts/FirebaseContext';
import { BrandLogo } from './BrandLogo';

type AuthMode = 'signin' | 'signup';

export const AuthScreen: React.FC = () => {
  const {
    user,
    emailVerified,
    authBusy,
    authError,
    authNotice,
    clearAuthMessages,
    signInWithGoogle,
    signInWithEmail,
    signUpWithEmail,
    resendVerificationEmail,
    refreshVerificationStatus,
    signOutUser,
  } = useFirebaseAuth();

  const [mode, setMode] = useState<AuthMode>('signin');
  const [email, setEmail] = useState('');
  const [confirmEmail, setConfirmEmail] = useState('');
  const [password, setPassword] = useState('');
  const [localError, setLocalError] = useState<string | null>(null);

  const displayedError = localError ?? authError;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    clearAuthMessages();

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !trimmedEmail.includes('@')) {
      setLocalError('Please enter a valid email address.');
      return;
    }
    if (mode === 'signup') {
      if (trimmedEmail.toLowerCase() !== confirmEmail.trim().toLowerCase()) {
        setLocalError('Email addresses do not match.');
        return;
      }
      if (password.length < 6) {
        setLocalError('Password must be at least 6 characters.');
        return;
      }
      await signUpWithEmail(trimmedEmail, password);
      return;
    }

    if (!password) {
      setLocalError('Please enter your password.');
      return;
    }
    await signInWithEmail(trimmedEmail, password);
  };

  // Pending Email Verification Screen
  if (user && !emailVerified) {
    return (
      <main className="min-h-screen home-dot-grid text-gray-600 flex items-center justify-center p-4 sm:p-6">
        <div className="w-full max-w-[420px] flex flex-col items-center">
          <div className="mb-6">
            <BrandLogo imgClassName="h-14 sm:h-16 w-auto" />
          </div>

          <div className="w-full rounded-2xl bg-[#ffffff] border border-slate-200/90 shadow-[0_8px_30px_rgba(15,23,42,0.08)] p-6 sm:p-7 space-y-4">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-[#E0F4FF] text-[#0284C7] flex items-center justify-center shrink-0">
                <MailCheck className="w-5 h-5" />
              </div>
              <div className="min-w-0">
                <h2 className="font-display text-base font-bold text-gray-600">
                  Verify your email
                </h2>
                <p className="text-xs text-slate-500 truncate">{user.email}</p>
              </div>
            </div>

            {authNotice && (
              <div className="flex items-start gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authNotice}</span>
              </div>
            )}

            {displayedError && (
              <div
                role="alert"
                className="flex items-start gap-2 text-xs text-[#ff0000] bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{displayedError}</span>
              </div>
            )}

            <button
              type="button"
              disabled={authBusy}
              onClick={() => void refreshVerificationStatus()}
              className="w-full min-h-[44px] px-6 py-3 rounded-full lg-btn-primary disabled:opacity-60 font-semibold text-sm flex items-center justify-center gap-2 cursor-pointer whitespace-nowrap"
            >
              <RefreshCw className={`w-4 h-4 ${authBusy ? 'animate-spin' : ''}`} />
              <span>I&apos;ve verified my email</span>
            </button>

            <div className="grid grid-cols-2 gap-2.5">
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void resendVerificationEmail()}
                className="min-h-[44px] px-4 py-2.5 rounded-[14px] lg-btn-secondary disabled:opacity-60 font-semibold text-xs cursor-pointer whitespace-nowrap"
              >
                Resend email
              </button>
              <button
                type="button"
                disabled={authBusy}
                onClick={() => void signOutUser()}
                className="min-h-[44px] px-4 py-2.5 rounded-[14px] lg-glass-control disabled:opacity-60 text-[#525866] font-semibold text-xs cursor-pointer whitespace-nowrap"
              >
                Back to sign in
              </button>
            </div>
          </div>
        </div>
      </main>
    );
  }

  return (
    <main className="min-h-screen home-dot-grid text-[#808796] flex items-center justify-center p-4 sm:p-6">
      <div className="w-full max-w-[460px] flex flex-col items-center">
        {/* Official Brand Logo */}
        <div className="mb-6">
          <BrandLogo imgClassName="h-14 sm:h-16 w-auto" />
        </div>

        {/* Minimal Centered Frosted Glass Card */}
        <div className="w-full rounded-[28px] lg-sheet lg-refract-edge p-6 sm:p-7 space-y-4">
          {/* Sign In / Sign Up Switcher */}
          <div
            className="grid grid-cols-2 gap-1 p-1 rounded-[18px] lg-segment-track"
            role="tablist"
            aria-label="Authentication mode"
          >
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signin'}
              onClick={() => {
                setMode('signin');
                setLocalError(null);
                clearAuthMessages();
              }}
              className={`min-h-[40px] px-3 py-2 text-sm font-semibold rounded-[14px] transition-all cursor-pointer whitespace-nowrap ${
                mode === 'signin'
                  ? 'lg-lens text-[#31b5ff]'
                  : 'text-[#808796] hover:text-[#525866]'
              }`}
            >
              Sign in
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={mode === 'signup'}
              onClick={() => {
                setMode('signup');
                setLocalError(null);
                clearAuthMessages();
              }}
              className={`min-h-[40px] px-3 py-2 text-sm font-semibold rounded-[14px] transition-all cursor-pointer whitespace-nowrap ${
                mode === 'signup'
                  ? 'lg-lens text-[#31b5ff]'
                  : 'text-[#808796] hover:text-[#525866]'
              }`}
            >
              Sign up
            </button>
          </div>

          <form onSubmit={(e) => void handleSubmit(e)} className="space-y-3" noValidate>
            <div>
              <label htmlFor="auth-email" className="sr-only">
                Email address
              </label>
              <input
                id="auth-email"
                type="email"
                autoComplete="email"
                placeholder="Email address"
                value={email}
                onChange={(e) => {
                  setEmail(e.target.value);
                  setLocalError(null);
                  clearAuthMessages();
                }}
                className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-gray-600 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#31b5ff]"
              />
            </div>

            {mode === 'signup' && (
              <div>
                <label htmlFor="auth-confirm-email" className="sr-only">
                  Confirm email address
                </label>
                <input
                  id="auth-confirm-email"
                  type="email"
                  autoComplete="email"
                  placeholder="Confirm email address"
                  value={confirmEmail}
                  onChange={(e) => {
                    setConfirmEmail(e.target.value);
                    setLocalError(null);
                    clearAuthMessages();
                  }}
                  className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-gray-600 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#31b5ff]"
                />
              </div>
            )}

            <div>
              <label htmlFor="auth-password" className="sr-only">
                Password
              </label>
              <input
                id="auth-password"
                type="password"
                autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                placeholder="Password"
                value={password}
                onChange={(e) => {
                  setPassword(e.target.value);
                  setLocalError(null);
                  clearAuthMessages();
                }}
                className="w-full h-11 px-3.5 rounded-xl bg-slate-50 border border-slate-200 text-sm text-gray-600 placeholder:text-slate-400 focus:outline-none focus:bg-white focus:border-[#31b5ff]"
              />
            </div>

            {authNotice && (
              <div className="flex items-start gap-2 text-xs text-emerald-800 bg-emerald-50 border border-emerald-200 rounded-xl px-3.5 py-2.5">
                <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{authNotice}</span>
              </div>
            )}

            {displayedError && (
              <div
                role="alert"
                className="flex items-start gap-2 text-xs text-[#ff0000] bg-rose-50 border border-rose-200 rounded-xl px-3.5 py-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{displayedError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-[1fr_auto] gap-2.5 pt-1">
              <button
                type="submit"
                disabled={authBusy}
                className="w-full min-h-[46px] px-6 py-3 rounded-full lg-btn-primary disabled:opacity-60 disabled:cursor-not-allowed font-semibold text-sm flex items-center justify-center cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#31b5ff] focus-visible:ring-offset-2"
              >
                {authBusy
                  ? mode === 'signin'
                    ? 'Signing in...'
                    : 'Creating...'
                  : mode === 'signin'
                    ? 'Log in'
                    : 'Sign up'}
              </button>

              <button
                type="button"
                disabled={authBusy}
                onClick={() => void signInWithGoogle()}
                className="w-full min-h-[46px] px-3.5 py-2.5 rounded-xl bg-[#ffffff] hover:bg-slate-50 active:scale-[0.99] disabled:opacity-60 disabled:cursor-not-allowed text-gray-600 border border-slate-200 font-semibold text-sm flex items-center justify-center gap-2 shadow-xs transition-all cursor-pointer whitespace-nowrap focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[#31b5ff] focus-visible:ring-offset-2"
              >
                <svg viewBox="0 0 24 24" className="w-4 h-4 shrink-0" aria-hidden="true">
                  <path
                    fill="#4285F4"
                    d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"
                  />
                  <path
                    fill="#34A853"
                    d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"
                  />
                  <path
                    fill="#FBBC05"
                    d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l2.85-2.22.81-.62z"
                  />
                  <path
                    fill="#EA4335"
                    d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"
                  />
                </svg>
                <span>Continue with Google</span>
              </button>
            </div>
          </form>
        </div>
      </div>
    </main>
  );
};
