import { useEffect, useRef, useState, type FormEvent } from 'react';
import { Mail } from 'lucide-react';
import { resetRequestError } from '../lib/authErrors';
import type { StratoClient } from '../lib/supabase';
import {
  AuthError,
  authInputClass,
  authLinkButtonClass,
  authPrimaryButtonClass,
  authSecondaryButtonClass,
} from './AuthShell';

const RESEND_WAIT_MS = 60_000;

interface PasswordResetRequestProps {
  supabase: StratoClient;
  email: string;
  onEmailChange: (email: string) => void;
  /** Why the user landed here, e.g. an expired link. */
  notice?: string;
  onBack: () => void;
}

/** "Reset your password", then "Check your email". */
export function PasswordResetRequest({
  supabase,
  email,
  onEmailChange,
  notice,
  onBack,
}: PasswordResetRequestProps) {
  const [sentTo, setSentTo] = useState<string | null>(null);
  const [sends, setSends] = useState(0);
  const [sending, setSending] = useState(false);
  const [waiting, setWaiting] = useState(false);
  const [shownNotice, setShownNotice] = useState(notice);
  const [emailError, setEmailError] = useState<string | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const headingRef = useRef<HTMLHeadingElement>(null);
  const emailRef = useRef<HTMLInputElement>(null);

  // On opening, and after each email sent.
  useEffect(() => {
    headingRef.current?.focus();
  }, [sends]);

  useEffect(() => {
    if (!waiting) return;
    const timer = window.setTimeout(() => setWaiting(false), RESEND_WAIT_MS);
    return () => window.clearTimeout(timer);
  }, [waiting]);

  async function send(address: string) {
    setSending(true);
    setErrorMessage(null);
    setShownNotice(undefined);
    try {
      const { error } = await supabase.auth.resetPasswordForEmail(address, {
        redirectTo: `${window.location.origin}/`,
      });
      if (error) throw error;
      setSentTo(address);
      setWaiting(true);
      setSends((count) => count + 1);
    } catch (err) {
      setErrorMessage(resetRequestError(err));
    } finally {
      setSending(false);
    }
  }

  function handleSubmit(e: FormEvent) {
    e.preventDefault();
    if (sending) return;
    const address = email.trim();
    if (!/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(address)) {
      setEmailError('Enter a valid email address.');
      emailRef.current?.focus();
      return;
    }
    setEmailError(null);
    void send(address);
  }

  const heading = (text: string) => (
    <h2
      ref={headingRef}
      tabIndex={-1}
      className="studio-heading-md text-[var(--text-primary)] focus:outline-none"
    >
      {text}
    </h2>
  );

  const back = (
    <button
      type="button"
      onClick={onBack}
      className={`${authLinkButtonClass} min-h-[44px] sm:min-h-[28px] px-1 self-center`}
    >
      Back to sign in
    </button>
  );

  if (sentTo) {
    return (
      <div className="flex flex-col gap-4">
        <div className="space-y-1.5">
          {heading('Check your email')}
          <p className="text-sm text-[var(--text-secondary)] break-words">
            If there's a Strato account for {sentTo}, we've sent a link to set a new password. It
            works for 1 hour and only once. Check your spam folder too.
          </p>
        </div>
        {errorMessage && <AuthError>{errorMessage}</AuthError>}
        <button
          type="button"
          disabled={waiting}
          aria-disabled={sending || undefined}
          aria-describedby={waiting ? 'reset-resend-wait' : undefined}
          onClick={() => {
            if (!sending) void send(sentTo);
          }}
          className={authSecondaryButtonClass}
        >
          {sending ? 'Sending…' : 'Send again'}
        </button>
        {waiting && (
          <p id="reset-resend-wait" className="text-sm text-center text-[var(--text-secondary)]">
            You can send it again 60 seconds after the last email.
          </p>
        )}
        {back}
      </div>
    );
  }

  return (
    <div className="flex flex-col gap-4">
      <div className="space-y-1.5">
        {heading('Reset your password')}
        <p className="text-sm text-[var(--text-secondary)]">
          Enter your email and we'll send you a link to set a new password.
        </p>
      </div>
      {shownNotice && <AuthError>{shownNotice}</AuthError>}
      <form onSubmit={handleSubmit} noValidate className="space-y-4">
        <div className="space-y-1.5">
          <label htmlFor="reset-email" className="block text-sm font-medium text-[var(--text-primary)]">
            Email address
          </label>
          <div className="relative">
            <Mail
              className="w-4 h-4 absolute left-3.5 top-1/2 -translate-y-1/2 text-[var(--text-muted)] pointer-events-none"
              aria-hidden="true"
            />
            <input
              ref={emailRef}
              id="reset-email"
              type="email"
              autoComplete="email"
              spellCheck={false}
              required
              aria-invalid={emailError ? true : undefined}
              aria-describedby={emailError ? 'reset-email-error' : undefined}
              value={email}
              onChange={(e) => onEmailChange(e.target.value)}
              placeholder="you@domain.com"
              className={`${authInputClass} pl-10`}
            />
          </div>
          {emailError && (
            <p id="reset-email-error" className="text-sm text-[var(--danger-text)]">
              {emailError}
            </p>
          )}
        </div>
        {errorMessage && <AuthError>{errorMessage}</AuthError>}
        <button type="submit" aria-disabled={sending || undefined} className={authPrimaryButtonClass}>
          {sending ? 'Sending…' : 'Send reset link'}
        </button>
      </form>
      {back}
    </div>
  );
}
