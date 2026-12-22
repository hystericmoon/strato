import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Eye, EyeOff, Lock } from 'lucide-react';
import { savePasswordError } from '../lib/authErrors';
import type { StratoClient } from '../lib/supabase';
import type { ThemeMode } from '../types/ui';
import {
  AuthCard,
  AuthError,
  AuthShell,
  authInputClass,
  authPrimaryButtonClass,
  authSecondaryButtonClass,
} from './AuthShell';

interface SetNewPasswordProps {
  supabase: StratoClient;
  email: string;
  theme: ThemeMode;
  onToggleTheme: () => void;
  /** The password was saved. `warning` replaces the usual confirmation. */
  onSaved: (warning?: string) => void;
  onKeep: () => void;
  /** The session from the link no longer works. */
  onExpired: () => Promise<void>;
}

/** The only screen after opening a reset link. */
export function SetNewPassword({
  supabase,
  email,
  theme,
  onToggleTheme,
  onSaved,
  onKeep,
  onExpired,
}: SetNewPasswordProps) {
  const [password, setPassword] = useState('');
  const [visible, setVisible] = useState(false);
  const [signOutOthers, setSignOutOthers] = useState(false);
  const [saving, setSaving] = useState(false);
  const [fieldError, setFieldError] = useState<string | null>(null);
  const [formError, setFormError] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const passwordRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    headingRef.current?.focus();
  }, []);

  function showFieldError(message: string) {
    setFieldError(message);
    passwordRef.current?.focus();
  }

  async function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (saving) return;
    setFieldError(null);
    setFormError(null);
    if (password.length < 6) {
      showFieldError('Password must be at least 6 characters.');
      return;
    }

    setSaving(true);
    try {
      const { error } = await supabase.auth.updateUser({ password });
      if (error) throw error;
    } catch (err) {
      const failure = savePasswordError(err);
      if (failure.kind === 'expired') {
        await onExpired();
        return;
      }
      setSaving(false);
      if (failure.kind === 'field') showFieldError(failure.message);
      else setFormError(failure.message);
      return;
    }

    let warning: string | undefined;
    if (signOutOthers) {
      // The password has changed by now, so a failure here must not look like the save failed.
      const failed = await supabase.auth
        .signOut({ scope: 'others' })
        .then(({ error }) => Boolean(error))
        .catch(() => true);
      if (failed) warning = 'Password changed, but other devices are still signed in.';
    }
    onSaved(warning);
  }

  return (
    <AuthShell theme={theme} onToggleTheme={onToggleTheme} skipLabel="Skip to the form" layout="centered">
      <AuthCard>
        <div className="space-y-1.5">
          <h1
            ref={headingRef}
            tabIndex={-1}
            className="studio-heading-md text-[var(--text-primary)] focus:outline-none"
          >
            Set a new password
          </h1>
          <p className="text-sm text-[var(--text-secondary)] break-words">for {email}</p>
        </div>

        <form onSubmit={handleSubmit} noValidate className="space-y-4">
          {/* Lets password managers update the entry for this account. */}
          <input
            type="email"
            autoComplete="username"
            value={email}
            readOnly
            tabIndex={-1}
            aria-hidden="true"
            className="sr-only"
          />

          <div className="space-y-1.5">
            <label htmlFor="new-password" className="block text-sm font-medium text-[var(--text-primary)]">
              New password
            </label>
            <div className="relative">
              <Lock
                className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
                aria-hidden="true"
              />
              <input
                ref={passwordRef}
                id="new-password"
                type={visible ? 'text' : 'password'}
                autoComplete="new-password"
                autoCapitalize="none"
                spellCheck={false}
                required
                minLength={6}
                aria-invalid={fieldError ? true : undefined}
                aria-describedby={
                  fieldError ? 'new-password-hint new-password-error' : 'new-password-hint'
                }
                value={password}
                onChange={(e) => setPassword(e.target.value)}
                className={`${authInputClass} pl-10 pr-12`}
              />
              <button
                type="button"
                onClick={() => setVisible((shown) => !shown)}
                aria-label={visible ? 'Hide password' : 'Show password'}
                className="absolute right-0 top-0 sm:right-1 sm:top-1 w-11 h-11 sm:w-9 sm:h-9 rounded-lg inline-flex items-center justify-center text-[var(--text-secondary)] hover:text-[var(--text-primary)] ui-transition"
              >
                {visible ? (
                  <EyeOff className="w-4 h-4" aria-hidden="true" />
                ) : (
                  <Eye className="w-4 h-4" aria-hidden="true" />
                )}
              </button>
            </div>
            <p id="new-password-hint" className="text-sm text-[var(--text-secondary)]">
              At least 6 characters
            </p>
            {fieldError && (
              <p id="new-password-error" className="text-sm text-[var(--danger-text)]">
                {fieldError}
              </p>
            )}
          </div>

          <div className="flex items-start gap-3">
            <input
              id="sign-out-others"
              type="checkbox"
              checked={signOutOthers}
              onChange={(e) => setSignOutOthers(e.target.checked)}
              aria-describedby="sign-out-others-hint"
              className="w-6 h-6 shrink-0 accent-[var(--accent)] dark:[color-scheme:dark]"
            />
            <div className="space-y-1">
              <label
                htmlFor="sign-out-others"
                className="block text-sm leading-6 font-medium text-[var(--text-primary)]"
              >
                Also sign out on my other devices
              </label>
              <p id="sign-out-others-hint" className="text-sm text-[var(--text-secondary)]">
                Do this if someone else may know your password. Anything not yet synced there could
                be lost.
              </p>
            </div>
          </div>

          {formError && <AuthError>{formError}</AuthError>}

          <button type="submit" aria-disabled={saving || undefined} className={authPrimaryButtonClass}>
            {saving ? 'Saving…' : 'Save new password'}
          </button>
          <button
            type="button"
            aria-disabled={saving || undefined}
            onClick={() => {
              if (!saving) onKeep();
            }}
            className={authSecondaryButtonClass}
          >
            Keep my current password
          </button>
        </form>
      </AuthCard>
    </AuthShell>
  );
}
