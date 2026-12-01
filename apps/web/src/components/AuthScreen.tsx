import { useState, type FormEvent } from 'react';
import type { SupabaseClient } from '@supabase/supabase-js';
import { Bookmark, Lock, Mail, Moon, Sun } from 'lucide-react';
import type { ThemeMode } from '../types/models';

interface AuthScreenProps {
  supabase: SupabaseClient | null;
  isSupabaseConfigured: boolean;
  configError?: string | null;
  theme: ThemeMode;
  onToggleTheme: () => void;
}

export function AuthScreen({
  supabase,
  isSupabaseConfigured,
  configError = null,
  theme,
  onToggleTheme,
}: AuthScreenProps) {
  const [mode, setMode] = useState<'signin' | 'signup'>('signin');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [infoMessage, setInfoMessage] = useState<string | null>(null);

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    setErrorMessage(null);
    setInfoMessage(null);

    const trimmedEmail = email.trim();
    if (!trimmedEmail || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(trimmedEmail)) {
      setErrorMessage('Enter a valid email address.');
      return;
    }
    if (password.length < 6) {
      setErrorMessage('Password must be at least 6 characters.');
      return;
    }

    if (!supabase || !isSupabaseConfigured) {
      setErrorMessage(
        configError ||
          'Supabase environment variables are not configured. Set VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to sign in.'
      );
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
    <div className="min-h-screen bg-[var(--md-sys-color-surface)] text-[var(--md-sys-color-on-surface)] flex flex-col">
      <a
        href="#auth-main"
        className="sr-only focus:not-sr-only focus:fixed focus:top-3 focus:left-3 focus:z-50 focus:px-4 focus:py-2.5 focus:rounded-full focus:bg-[var(--md-sys-color-primary)] focus:text-[var(--md-sys-color-on-primary)] m3-label-large"
      >
        Skip to sign in
      </a>

      <header className="w-full max-w-6xl mx-auto px-4 sm:px-6 py-4 sm:py-5 flex items-center justify-between gap-6">
        <div className="flex items-center gap-2.5 whitespace-nowrap shrink-0">
          <span className="w-9 h-9 rounded-[12px] bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] flex items-center justify-center">
            <Bookmark className="w-4 h-4" aria-hidden="true" />
          </span>
          <span className="m3-title-large text-[var(--md-sys-color-on-surface)]">Strato</span>
        </div>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'dark' ? 'Switch to light theme' : 'Switch to dark theme'}
          className="min-h-[44px] px-4 rounded-full bg-[var(--md-sys-color-surface-container-low)] hover:bg-[var(--md-sys-color-surface-container-high)] active:scale-[0.98] text-[var(--md-sys-color-on-surface-variant)] m3-label-large inline-flex items-center gap-2 m3-state-layer whitespace-nowrap shrink-0"
        >
          {theme === 'dark' ? (
            <>
              <Sun className="w-4 h-4" aria-hidden="true" />
              <span>Light theme</span>
            </>
          ) : (
            <>
              <Moon className="w-4 h-4" aria-hidden="true" />
              <span>Dark theme</span>
            </>
          )}
        </button>
      </header>

      <main
        id="auth-main"
        className="flex-1 w-full max-w-6xl mx-auto px-4 sm:px-6 pb-12 pt-4 grid grid-cols-1 lg:grid-cols-12 gap-8 items-center"
      >
        <section className="lg:col-span-7 space-y-6">
          <div className="space-y-3 max-w-xl">
            <h1 className="m3-headline-medium text-[var(--md-sys-color-on-surface)]">
              Bookmarks and visual references, organized in one quiet space.
            </h1>
            <p className="m3-body-large text-[var(--md-sys-color-on-surface-variant)]">
              Save links with automatic page metadata, compress moodboard imagery into private
              storage, and keep every device updated in real time.
            </p>
          </div>

          <div className="hidden sm:grid sm:grid-cols-3 gap-4 max-w-2xl sm:h-[360px]">
            <div className="rounded-[16px] overflow-hidden bg-[var(--md-sys-color-surface-container-low)] h-full">
              <img
                src="/src/assets/images/moodboard_brutalist_concrete_1796044087211.jpg"
                alt="Board-formed concrete courtyard study"
                width={600}
                height={800}
                fetchPriority="high"
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
            <div className="grid grid-rows-2 gap-3 sm:gap-4 h-full">
              <div className="rounded-[16px] overflow-hidden bg-[var(--md-sys-color-surface-container-low)] h-full">
                <img
                  src="/src/assets/images/moodboard_ceramic_vessels_1796044087914.jpg"
                  alt="Matte stoneware ceramic vessels"
                  width={800}
                  height={600}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
              <div className="rounded-[16px] overflow-hidden bg-[var(--md-sys-color-surface-container-low)] h-full">
                <img
                  src="/src/assets/images/moodboard_industrial_audio_1796044091290.jpg"
                  alt="Anodized aluminum rotary audio controller"
                  width={800}
                  height={600}
                  referrerPolicy="no-referrer"
                  className="w-full h-full object-cover"
                />
              </div>
            </div>
            <div className="rounded-[16px] overflow-hidden bg-[var(--md-sys-color-surface-container-low)] h-full">
              <img
                src="/src/assets/images/moodboard_swiss_typography_1796044086195.jpg"
                alt="Swiss grid typography monograph"
                width={600}
                height={800}
                referrerPolicy="no-referrer"
                className="w-full h-full object-cover"
              />
            </div>
          </div>
        </section>

        <section className="lg:col-span-5">
          <div className="rounded-[28px] bg-[var(--md-sys-color-surface-container-low)] p-6 sm:p-8 space-y-6 border border-[var(--md-sys-color-outline-variant)]/55">
            <div className="space-y-1.5">
              <h2 className="m3-headline-small text-[var(--md-sys-color-on-surface)]">
                {mode === 'signin' ? 'Sign in to Strato' : 'Create your account'}
              </h2>
              <p className="m3-body-medium text-[var(--md-sys-color-on-surface-variant)]">
                {mode === 'signin'
                  ? 'Access your synced collections, tags, and visual boards.'
                  : 'Register with your email to sync across desktop and mobile.'}
              </p>
            </div>

            <div
              role="group"
              aria-label="Authentication mode"
              className="grid grid-cols-2 rounded-full border border-[var(--md-sys-color-outline)] overflow-hidden"
            >
              <button
                type="button"
                aria-pressed={mode === 'signin'}
                onClick={() => {
                  setMode('signin');
                  setErrorMessage(null);
                }}
                className={`min-h-[44px] m3-label-large m3-state-layer whitespace-nowrap ${
                  mode === 'signin'
                    ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                    : 'bg-transparent text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-high)]'
                }`}
              >
                Sign in
              </button>
              <button
                type="button"
                aria-pressed={mode === 'signup'}
                onClick={() => {
                  setMode('signup');
                  setErrorMessage(null);
                }}
                className={`min-h-[44px] m3-label-large border-l border-[var(--md-sys-color-outline)] m3-state-layer whitespace-nowrap ${
                  mode === 'signup'
                    ? 'bg-[var(--md-sys-color-secondary-container)] text-[var(--md-sys-color-on-secondary-container)]'
                    : 'bg-transparent text-[var(--md-sys-color-on-surface)] hover:bg-[var(--md-sys-color-surface-container-high)]'
                }`}
              >
                Create account
              </button>
            </div>

            <form onSubmit={handleSubmit} noValidate className="space-y-4">
              <div className="space-y-1.5">
                <label
                  htmlFor="auth-email"
                  className="block m3-label-medium text-[var(--md-sys-color-on-surface-variant)]"
                >
                  Email address
                </label>
                <div className="relative">
                  <Mail
                    className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--md-sys-color-on-surface-variant)] pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-email"
                    type="email"
                    autoComplete="email"
                    required
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="name@domain.com"
                    className="w-full h-12 pl-10 pr-4 rounded-[12px] bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline)] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)]/75 m3-body-medium focus:border-[var(--md-sys-color-primary)]"
                  />
                </div>
              </div>

              <div className="space-y-1.5">
                <label
                  htmlFor="auth-password"
                  className="block m3-label-medium text-[var(--md-sys-color-on-surface-variant)]"
                >
                  Password
                </label>
                <div className="relative">
                  <Lock
                    className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--md-sys-color-on-surface-variant)] pointer-events-none"
                    aria-hidden="true"
                  />
                  <input
                    id="auth-password"
                    type="password"
                    autoComplete={mode === 'signin' ? 'current-password' : 'new-password'}
                    required
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="At least 6 characters"
                    className="w-full h-12 pl-10 pr-4 rounded-[12px] bg-[var(--md-sys-color-surface-container-lowest)] border border-[var(--md-sys-color-outline)] text-[var(--md-sys-color-on-surface)] placeholder:text-[var(--md-sys-color-on-surface-variant)]/75 m3-body-medium focus:border-[var(--md-sys-color-primary)]"
                  />
                </div>
              </div>

              {errorMessage && (
                <div
                  role="alert"
                  className="rounded-[12px] px-4 py-3 bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] m3-body-small"
                >
                  {errorMessage}
                </div>
              )}

              {infoMessage && (
                <div
                  role="status"
                  className="rounded-[12px] px-4 py-3 bg-[var(--md-sys-color-primary-container)] text-[var(--md-sys-color-on-primary-container)] m3-body-small"
                >
                  {infoMessage}
                </div>
              )}

              <button
                type="submit"
                disabled={submitting || !isSupabaseConfigured}
                className="w-full min-h-[44px] rounded-full bg-[var(--md-sys-color-primary)] text-[var(--md-sys-color-on-primary)] m3-label-large inline-flex items-center justify-center hover:opacity-95 active:scale-[0.99] disabled:opacity-55 m3-state-layer"
              >
                {submitting
                  ? 'Signing in...'
                  : mode === 'signin'
                    ? 'Sign in'
                    : 'Create account'}
              </button>
            </form>

            {!isSupabaseConfigured && (
              <div
                role="alert"
                className="rounded-[12px] px-4 py-3 bg-[var(--md-sys-color-error-container)] text-[var(--md-sys-color-on-error-container)] m3-body-small"
              >
                {configError ||
                  'Supabase credentials (VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY) are required to sign in.'}
              </div>
            )}
          </div>
        </section>
      </main>
    </div>
  );
}
