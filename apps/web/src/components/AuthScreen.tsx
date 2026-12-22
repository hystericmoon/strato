import { useEffect, useRef, useState, type FormEvent } from 'react';
import type { StratoClient } from '../lib/supabase';
import { Lock, Mail } from 'lucide-react';
import type { ThemeMode } from '../types/ui';
import {
  AuthCard,
  AuthError,
  AuthShell,
  authInputClass,
  authLinkButtonClass,
  authPrimaryButtonClass,
} from './AuthShell';
import { PasswordResetRequest } from './PasswordResetRequest';
import imgConcrete from '../assets/images/moodboard_brutalist_concrete_1796044087211.jpg';
import imgCeramic from '../assets/images/moodboard_ceramic_vessels_1796044087914.jpg';
import imgAudio from '../assets/images/moodboard_industrial_audio_1796044091290.jpg';
import imgSwiss from '../assets/images/moodboard_swiss_typography_1796044086195.jpg';

/** Where the screen opens. */
export interface AuthStart {
  view: 'signin' | 'reset';
  /** Shown above the reset form. */
  notice?: string;
}

interface AuthScreenProps {
  supabase: StratoClient;
  start: AuthStart;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export function AuthScreen({
  supabase,
  start,
  theme,
  onToggleTheme,
}: AuthScreenProps) {
  const [resetting, setResetting] = useState(start.view === 'reset');
  const [resetNotice, setResetNotice] = useState(start.notice);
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
  const forgotRef = useRef<HTMLButtonElement>(null);
  const returning = useRef(false);

  // Back from the reset form, focus returns to the button that opened it.
  useEffect(() => {
    if (resetting || !returning.current) return;
    returning.current = false;
    forgotRef.current?.focus();
  }, [resetting]);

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
      mode === 'signin'
        ? password
          ? null
          : 'Enter your password.'
        : password.length < 6
          ? 'Password must be at least 6 characters.'
          : null;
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
    <AuthShell theme={theme} onToggleTheme={onToggleTheme} skipLabel="Skip to sign in" layout="split">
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
        <AuthCard>
          {resetting ? (
            <PasswordResetRequest
              supabase={supabase}
              email={email}
              onEmailChange={setEmail}
              notice={resetNotice}
              onBack={() => {
                returning.current = true;
                setResetting(false);
                setResetNotice(undefined);
                setMode('signin');
                clearErrors();
              }}
            />
          ) : (
            <>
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
                      className={`${authInputClass} pl-10`}
                    />
                  </div>
                  {emailError && (
                    <p id="auth-email-error" className="text-sm text-[var(--danger-text)]">
                      {emailError}
                    </p>
                  )}
                </div>

                <div className="relative">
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
                        minLength={mode === 'signup' ? 6 : undefined}
                        aria-invalid={passwordError ? true : undefined}
                        aria-describedby={
                          [mode === 'signup' && 'auth-password-hint', passwordError && 'auth-password-error']
                            .filter(Boolean)
                            .join(' ') || undefined
                        }
                        value={password}
                        onChange={(e) => setPassword(e.target.value)}
                        className={`${authInputClass} pl-10`}
                      />
                    </div>
                    {mode === 'signup' && (
                      <p id="auth-password-hint" className="text-sm text-[var(--text-secondary)]">
                        At least 6 characters
                      </p>
                    )}
                    {passwordError && (
                      <p id="auth-password-error" className="text-sm text-[var(--danger-text)]">
                        {passwordError}
                      </p>
                    )}
                  </div>
                  {/* Beside the label on screen, after the field in tab order. Absolute, so the
                      taller touch target on small screens does not move anything. */}
                  {mode === 'signin' && (
                    <button
                      ref={forgotRef}
                      type="button"
                      onClick={() => {
                        clearErrors();
                        setInfoMessage(null);
                        setResetting(true);
                      }}
                      className={`${authLinkButtonClass} absolute right-0 -top-[18px] min-h-[44px] min-w-[24px] pb-1.5 inline-flex items-end sm:-top-0.5 sm:min-h-[24px] sm:pb-0 sm:items-center`}
                    >
                      Forgot password?
                    </button>
                  )}
                </div>

                {errorMessage && <AuthError>{errorMessage}</AuthError>}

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
                  className={authPrimaryButtonClass}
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
            </>
          )}
        </AuthCard>
      </section>
    </AuthShell>
  );
}
