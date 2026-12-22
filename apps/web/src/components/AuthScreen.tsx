import { useRef, useState, type FormEvent } from 'react';
import type { StratoClient } from '../lib/supabase';
import { Lock, Mail, Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../types/ui';
import { StratoMark } from './StratoMark';
import imgConcrete from '../assets/images/moodboard_brutalist_concrete_1796044087211.jpg';
import imgCeramic from '../assets/images/moodboard_ceramic_vessels_1796044087914.jpg';
import imgAudio from '../assets/images/moodboard_industrial_audio_1796044091290.jpg';
import imgSwiss from '../assets/images/moodboard_swiss_typography_1796044086195.jpg';

interface AuthScreenProps {
  supabase: StratoClient;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export function AuthScreen({
  supabase,
  theme,
  onToggleTheme,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [passwordError, setPasswordError] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);
  const emailRef = useRef<HTMLInputElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  function clearErrors() {
    setErrorMessage(null);
    setEmailError(null);
    setPasswordError(null);
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    clearErrors();
    setInfoMessage(null);

    const trimmedEmail = email.trim();
    const nextEmailError =
      !trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)
        ? 'Enter a valid email address.'
        : null;
    const nextPasswordError =
      password.length < 6 ? 'Password must be at least 6 characters.' : null;
    if (nextEmailError || nextPasswordError) {
      setEmailError(nextEmailError);
      setPasswordError(nextPasswordError);
      // Move focus to the first invalid field so keyboard and screen-reader users land on the problem.
      (nextEmailError ? emailRef.current : passwordRef.current)?.focus();
      return;
    }

    setSubmitting(true);
    try {
      if (mode === 'signin') {
        const { error } = await supabase.auth.signInWithPassword({
          email: trimmedEmail,
          password,
        });
        if (error) throw error;
      } else {
        const { data, error } = await supabase.auth.signUp({
          email: trimmedEmail,
          password,
        });
        if (error) throw error;
        if (!data.session) {
          setInfoMessage(
            'Account created. Check your inbox to confirm your email address, then sign in.'
          );
          setMode('signin');
        }
      }
    } catch (err) {
      setErrorMessage(
        err instanceof Error ? err.message : 'Authentication failed. Please try again.'
      );
    } finally {
      setSubmitting(false);
    }
  }

  return (
    <div className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex flex-col">
      <a
        href="#auth-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-lg focus:bg-[var(--cta-bg)] focus:text-[var(--cta-fg)] text-sm font-medium"
      >
        Skip to sign in
      </a>

      <header className="sticky top-0 z-20 bg-[var(--bg-canvas)]/90 backdrop-blur-md border-b border-[var(--border-subtle)]">
        <div className="w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 h-14 flex items-center justify-between gap-4">
          <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
            <span className="w-8 h-8 rounded-lg bg-[var(--brand-tile)] text-[var(--brand-mark)] flex items-center justify-center shrink-0">
              <StratoMark className="w-[18px] h-[18px]" />
            </span>
            <span className="font-display text-[1.0625rem] font-semibold tracking-tight text-[var(--text-primary)]">
              Strato
            </span>
          </div>

          <button
            type="button"
            onClick={onToggleTheme}
            aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
            className="min-h-[44px] sm:min-h-[36px] px-3.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-strong)] hover:bg-[var(--bg-subtle)] active:scale-[0.98] text-[var(--text-primary)] text-sm font-medium inline-flex items-center gap-2 ui-transition whitespace-nowrap shrink-0"
          >
            {theme === 'dark' ? (
              <>
                <Sun className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
                <span>Light theme</span>
              </>
            ) : (
              <>
                <Moon className="w-4 h-4 text-[var(--text-secondary)]" aria-hidden="true" />
                <span>Dark theme</span>
              </>
            )}
          </button>
        </div>
      </header>

      <main
        id="auth-main"
        tabIndex={-1}
        className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 lg:px-8 py-8 sm:py-12 grid grid-cols-1 lg:grid-cols-12 gap-8 lg:gap-12 items-center"
      >
        <section className="lg:col-span-7 space-y-6">
          <div className="space-y-3 max-w-xl">
            <h1 className="studio-heading-xl text-[var(--text-primary)]">
              Links, images and notes in one studio.
            </h1>
            <p className="text-base leading-relaxed text-[var(--text-secondary)]">
              Save links with automatic page metadata, compress images straight to private
              storage, and keep every device updated in real time.
            </p>
          </div>

          <div
            aria-hidden="true"
            className="hidden sm:block rounded-2xl border border-[var(--border-subtle)] bg-[var(--bg-surface)] p-3 shadow-[var(--shadow-card)] max-w-2xl"
          >
            <div className="grid grid-cols-3 gap-3 h-[340px]">
              <div className="rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-subtle)] h-full">
                <img
                  src={imgConcrete}
                  alt=""
                  width={600}
                  height={800}
                  fetchPriority="high"
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="grid grid-rows-2 gap-3 h-full">
                <div className="rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-subtle)] h-full">
                  <img
                    src={imgCeramic}
                    alt=""
                    width={800}
                    height={600}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
                <div className="rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-subtle)] h-full">
                  <img
                    src={imgAudio}
                    alt=""
                    width={800}
                    height={600}
                    referrerPolicy="no-referrer"
                    className="w-full h-full object-cover"
                  />
                </div>
              </div>
              <div className="rounded-xl overflow-hidden border border-[var(--border-subtle)] bg-[var(--bg-subtle)] h-full">
                <img
                  src={imgSwiss}
                  alt=""
                  width={600}
                  height={800}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
          </div>
        </section>

        <section className="lg:col-span-5">
          <div className="rounded-2xl bg-[var(--bg-surface)] p-6 sm:p-8 space-y-6 border border-[var(--border-subtle)] shadow-[var(--shadow-card)]">
            <div className="space-y-1.5">
              <h2 className="studio-heading-md text-[var(--text-primary)]">
                {mode === 'signin' ? 'Sign in to Strato' : 'Create your account'}
              </h2>
              <p className="text-sm text-[var(--text-secondary)]">
                {mode === 'signin'
                  ? 'Access your synced references, collections and tags.'
                  : 'Register with your email to sync across desktop and mobile.'}
              </p>
            </div>

            <div
              role="group"
              aria-label="Authentication mode"
              className="grid grid-cols-2 p-1 rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] gap-1"
            >
              <button
                type="button"
                aria-pressed={mode === 'signin'}
                onClick={() => {
                  setMode('signin');
                  clearErrors();
                }}
                className={`min-h-[44px] sm:min-h-[38px] rounded-md text-sm font-medium ui-transition whitespace-nowrap ${
                  mode === 'signin'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] shadow-xs font-semibold'
                    : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                aria-pressed={mode === 'signup'}
                onClick={() => {
                  setMode('signup');
                  clearErrors();
                }}
                className={`min-h-[44px] sm:min-h-[38px] rounded-md text-sm font-medium ui-transition whitespace-nowrap ${
                  mode === 'signup'
                    ? 'bg-[var(--bg-surface)] text-[var(--text-primary)] border border-[var(--border-subtle)] shadow-xs font-semibold'
                    : 'bg-transparent text-[var(--text-secondary)] hover:text-[var(--text-primary)] border border-transparent'
                }`}
              >
                Create account
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-email"
                  className="block text-sm font-medium text-[var(--text-primary)]"
                >
                  Email address
                </label>
                <div className="relative">
                  <Mail
                    className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    ref={emailRef}
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    spellCheck={false}
                    required
                    aria-invalid={emailError ? true : undefined}
                    aria-describedby={emailError ? 'auth-email-error' : undefined}
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="you@domain.com"
                    className="w-full h-11 pl-10 pr-3.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] aria-[invalid=true]:border-[var(--danger-fg)] text-[var(--text-primary)] placeholder:text-[var(--text-muted)] text-sm focus:border-[var(--accent)] ui-transition"
                  />
                </div>
                {emailError && (
                  <p id="auth-email-error" className="text-sm text-[var(--danger-text)]">
                    {emailError}
                  </p>
                )}
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="auth-password"
                  className="block text-sm font-medium text-[var(--text-primary)]"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    ref={passwordRef}
                    id="auth-password"
                    type="password"
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    required
                    minLength={6}
                    aria-invalid={passwordError ? true : undefined}
                    aria-describedby={
                      passwordError ? 'auth-password-hint auth-password-error' : 'auth-password-hint'
                    }
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    className="w-full h-11 pl-10 pr-3.5 rounded-lg bg-[var(--bg-surface)] border border-[var(--border-input)] aria-[invalid=true]:border-[var(--danger-fg)] text-[var(--text-primary)] text-sm focus:border-[var(--accent)] ui-transition"
                  />
                </div>
                <p id="auth-password-hint" className="text-sm text-[var(--text-secondary)]">
                  At least 6 characters
                </p>
                {passwordError && (
                  <p id="auth-password-error" className="text-sm text-[var(--danger-text)]">
                    {passwordError}
                  </p>
                )}
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-lg px-3.5 py-2.5 bg-[var(--danger-bg)] border border-[var(--danger-fg)]/35 text-[var(--danger-text)] text-sm"
                >
                  {errorMessage}
                </div>
              )}

              {infoMessage && (
                <div
                  role="status"
                  className="rounded-lg px-3.5 py-2.5 bg-[var(--accent-soft)] border border-[var(--accent)]/35 text-[var(--accent-soft-fg)] text-sm"
                >
                  {infoMessage}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting}
                className="w-full min-h-[44px] rounded-lg bg-[var(--cta-bg)] text-[var(--cta-fg)] hover:bg-[var(--cta-hover)] text-sm font-medium inline-flex items-center justify-center active:scale-[0.99] disabled:opacity-55 ui-transition"
              >
                {submitting
                  ? mode === 'signin'
                    ? 'Signing in...'
                    : 'Creating account...'
                  : mode === 'signin'
                    ? 'Sign in'
                    : 'Create account'}
              </button>
            </form>

          </div>
        </section>
      </main>
    </div>
  );
}
