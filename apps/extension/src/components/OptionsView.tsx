import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  RotateCcw,
  Save,
} from 'lucide-react';
import type { ExtensionConfig, RuntimeSnapshot } from '../lib/simulatorRuntime';

interface OptionsViewProps {
  snapshot: RuntimeSnapshot;
  isDark: boolean;
  onSaveConfig: (partial: Partial<ExtensionConfig>) => Promise<void>;
  onSignIn: (email: string, password: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onRefreshJwt: () => Promise<void>;
  onResetDemo: () => void;
}

export function OptionsView({
  snapshot,
  isDark,
  onSaveConfig,
  onSignIn,
  onSignOut,
  onRefreshJwt,
  onResetDemo,
}: OptionsViewProps) {
  const [connectionMode, setConnectionMode] = useState<'sandbox' | 'live'>(
    snapshot.config.connectionMode
  );
  const [syncInterval, setSyncInterval] = useState(String(snapshot.config.syncIntervalMinutes));
  const [rootFolderName, setRootFolderName] = useState(snapshot.config.rootFolderName);
  const [theme, setTheme] = useState<'light' | 'dark'>(isDark ? 'dark' : 'light');

  const [email, setEmail] = useState(snapshot.session?.user?.email || 'alex.chen@studio.dev');
  const [password, setPassword] = useState('');

  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const { bakedEnv } = snapshot;

  useEffect(() => {
    setTheme(isDark ? 'dark' : 'light');
  }, [isDark]);

  async function handleModeChange(mode: 'sandbox' | 'live') {
    setConnectionMode(mode);
    await onSaveConfig({ connectionMode: mode });
    setBanner(null);
  }

  async function handleSettingsSubmit(event: FormEvent) {
    event.preventDefault();
    const intervalNum = Number.parseInt(syncInterval, 10);
    const trimmedRoot = rootFolderName.trim();

    if (!Number.isFinite(intervalNum) || intervalNum < 1 || intervalNum > 1440) {
      setBanner({
        kind: 'error',
        text: 'Sync interval must be between 1 and 1440 minutes.',
      });
      return;
    }
    if (!trimmedRoot) {
      setBanner({
        kind: 'error',
        text: 'Root bookmark folder name cannot be empty.',
      });
      return;
    }

    await onSaveConfig({
      connectionMode,
      syncIntervalMinutes: intervalNum,
      rootFolderName: trimmedRoot,
      theme,
    });

    setBanner({
      kind: 'success',
      text: `Saved settings to chrome.storage.local. Periodic sync scheduled every ${intervalNum} min under "${trimmedRoot}".`,
    });
  }

  async function handleAuthSubmit(event: FormEvent) {
    event.preventDefault();
    if (!email.trim() || !password.trim()) {
      setBanner({ kind: 'error', text: 'Enter both email and password to sign in.' });
      return;
    }
    setAuthBusy(true);
    setBanner(null);
    try {
      await onSaveConfig({ connectionMode });
      await onSignIn(email.trim(), password);
      setPassword('');
      setBanner({
        kind: 'success',
        text: `Authenticated ${email.trim()}. Access JWT and refresh_token stored in chrome.storage.local.`,
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'Authentication failed.',
      });
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleRefreshToken() {
    setAuthBusy(true);
    setBanner(null);
    try {
      await onRefreshJwt();
      setBanner({
        kind: 'success',
        text: 'Refreshed Supabase access JWT using stored refresh_token.',
      });
    } catch (err) {
      setBanner({
        kind: 'error',
        text: err instanceof Error ? err.message : 'JWT refresh failed.',
      });
    } finally {
      setAuthBusy(false);
    }
  }

  async function handleSignOutClick() {
    await onSignOut();
    setBanner({
      kind: 'success',
      text: 'Cleared Supabase session tokens from chrome.storage.local.',
    });
  }

  const expiryText = snapshot.session?.expires_at
    ? new Date(snapshot.session.expires_at * 1000).toLocaleTimeString([], {
        hour: '2-digit',
        minute: '2-digit',
        second: '2-digit',
      })
    : 'None';

  return (
    <div className="mx-auto max-w-3xl px-6 py-8">
      <div className="mb-6 flex flex-col justify-between gap-4 sm:flex-row sm:items-center">
        <div>
          <h1 className="text-2xl font-bold tracking-tight">Extension Options</h1>
          <p
            className="mt-1 text-sm"
            style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
          >
            Supabase credentials are permanently baked from AI Studio Project Secrets. Configure
            your sync schedule and RLS session below.
          </p>
        </div>

        <div
          className="inline-flex shrink-0 items-center gap-1 self-start rounded-full p-1 sm:self-center"
          style={{ backgroundColor: 'var(--md-sys-color-surface-container-high)' }}
          role="group"
          aria-label="Backend mode"
        >
          {(['sandbox', 'live'] as const).map((mode) => {
            const active = connectionMode === mode;
            return (
              <button
                key={mode}
                type="button"
                aria-pressed={active}
                onClick={() => handleModeChange(mode)}
                className="rounded-full px-3.5 py-1.5 text-xs font-semibold whitespace-nowrap transition-colors"
                style={{
                  backgroundColor: active
                    ? 'var(--md-sys-color-surface-container-lowest)'
                    : 'transparent',
                  color: active
                    ? 'var(--md-sys-color-on-surface)'
                    : 'var(--md-sys-color-on-surface-variant)',
                }}
              >
                {mode === 'sandbox' ? 'Local Sandbox' : 'Live Supabase'}
              </button>
            );
          })}
        </div>
      </div>

      {banner && (
        <div
          role="status"
          className="mb-6 flex items-start gap-2.5 rounded-2xl px-4 py-3 text-sm"
          style={{
            backgroundColor:
              banner.kind === 'error'
                ? 'var(--md-sys-color-error-container)'
                : 'var(--md-sys-color-success-container)',
            color:
              banner.kind === 'error'
                ? 'var(--md-sys-color-on-error-container)'
                : 'var(--md-sys-color-on-success-container)',
          }}
        >
          {banner.kind === 'error' ? (
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          ) : (
            <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
          )}
          <span>{banner.text}</span>
        </div>
      )}

      <div className="space-y-6">
        {/* Card 1: Baked Project Environment & Sync Schedule */}
        <section
          aria-label="Baked Supabase Project and Sync Schedule"
          className="m3-surface-low rounded-[28px] border p-6"
          style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
        >
          <div className="mb-4 flex flex-wrap items-center justify-between gap-2">
            <h2 className="text-base font-bold">Baked Project Environment &amp; Sync Schedule</h2>
            <span
              className="inline-flex items-center gap-1.5 text-xs font-medium"
              style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Managed via AI Studio Secrets</span>
            </span>
          </div>

          <div
            className="mb-5 rounded-2xl p-4"
            style={{ backgroundColor: 'var(--md-sys-color-surface-container-high)' }}
            data-testid="baked-env-status"
          >
            {bakedEnv.isConfigured ? (
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-sm font-semibold">
                  <CheckCircle2
                    className="h-4 w-4 shrink-0"
                    style={{ color: 'var(--md-sys-color-success)' }}
                    aria-hidden="true"
                  />
                  <span className="font-mono">{bakedEnv.projectHost}</span>
                </div>
                <p
                  className="font-mono text-xs"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  Anon Key: {bakedEnv.maskedAnonKey} · Permanently baked into app &amp; ZIP export
                </p>
              </div>
            ) : (
              <div className="space-y-1.5">
                <div className="text-sm font-semibold">
                  Waiting for AI Studio Project Secrets
                </div>
                <p
                  className="text-xs leading-relaxed"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  Open this project&apos;s <strong className="font-semibold">Settings → Secrets</strong>{' '}
                  panel in AI Studio and add{' '}
                  <code className="font-mono">SUPABASE_URL</code> and{' '}
                  <code className="font-mono">SUPABASE_ANON_KEY</code>. They will be permanently
                  baked into both this live app and every exported Chrome Extension ZIP (inside{' '}
                  <code className="font-mono">lib/env.js</code>).
                </p>
              </div>
            )}
          </div>

          <form onSubmit={handleSettingsSubmit} noValidate className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
              <div>
                <label
                  htmlFor="opt-sync-interval"
                  className="mb-1.5 block text-xs font-semibold"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  Sync Interval (minutes)
                </label>
                <input
                  id="opt-sync-interval"
                  type="number"
                  min={1}
                  max={1440}
                  value={syncInterval}
                  onChange={(e) => setSyncInterval(e.target.value)}
                  className="m3-pill-input h-11 w-full px-4 font-mono text-sm tabular-nums"
                />
              </div>

              <div>
                <label
                  htmlFor="opt-root-folder"
                  className="mb-1.5 block text-xs font-semibold"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  Root Bookmark Folder
                </label>
                <input
                  id="opt-root-folder"
                  type="text"
                  value={rootFolderName}
                  onChange={(e) => setRootFolderName(e.target.value)}
                  placeholder="Hub Sync"
                  className="m3-pill-input h-11 w-full px-4 text-sm"
                />
              </div>

              <div>
                <label
                  htmlFor="opt-theme"
                  className="mb-1.5 block text-xs font-semibold"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  Theme
                </label>
                <select
                  id="opt-theme"
                  value={theme}
                  onChange={(e) => {
                    const next = e.target.value as 'light' | 'dark';
                    setTheme(next);
                    onSaveConfig({ theme: next });
                  }}
                  className="m3-pill-input h-11 w-full cursor-pointer pl-4 pr-8 text-sm"
                  style={{ colorScheme: isDark ? 'dark' : 'light' }}
                >
                  <option value="light">Light</option>
                  <option value="dark">Dark</option>
                </select>
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-2">
              <button
                type="submit"
                className="m3-btn-filled inline-flex h-10 items-center gap-2 px-5 text-sm font-semibold"
              >
                <Save className="h-4 w-4" aria-hidden="true" />
                <span>Save Settings</span>
              </button>

              <button
                type="button"
                onClick={onResetDemo}
                className="m3-btn-outlined inline-flex h-10 items-center gap-2 px-4 text-xs font-semibold"
              >
                <RotateCcw className="h-3.5 w-3.5" aria-hidden="true" />
                <span>Reset Sandbox Data</span>
              </button>
            </div>
          </form>
        </section>

        {/* Card 2: Supabase User Sign-In & JWT Refresh */}
        <section
          aria-label="Supabase User Session"
          className="m3-surface-low rounded-[28px] border p-6"
          style={{ borderColor: 'var(--md-sys-color-outline-variant)' }}
        >
          <h2 className="mb-4 text-base font-bold">Supabase User Authentication (RLS)</h2>

          {snapshot.session ? (
            <div
              className="mb-5 flex flex-wrap items-center justify-between gap-4 rounded-2xl p-4"
              style={{ backgroundColor: 'var(--md-sys-color-surface-container-high)' }}
            >
              <div className="min-w-0">
                <div className="text-sm font-semibold">{snapshot.session.user.email}</div>
                <div
                  className="mt-0.5 truncate font-mono text-xs tabular-nums"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  user_id: {snapshot.session.user.id} · JWT expires {expiryText}
                </div>
              </div>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleRefreshToken}
                  disabled={authBusy}
                  className="m3-btn-tonal inline-flex h-9 items-center gap-1.5 px-3.5 text-xs font-semibold whitespace-nowrap disabled:opacity-60"
                >
                  <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Refresh JWT</span>
                </button>
                <button
                  type="button"
                  onClick={handleSignOutClick}
                  disabled={authBusy}
                  className="m3-btn-outlined inline-flex h-9 items-center gap-1.5 px-3.5 text-xs font-semibold whitespace-nowrap disabled:opacity-60"
                >
                  <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Sign Out</span>
                </button>
              </div>
            </div>
          ) : (
            <p
              className="mb-4 text-sm"
              style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
            >
              No active user session. Sign in below to obtain an RLS access token and refresh token.
            </p>
          )}

          <form onSubmit={handleAuthSubmit} noValidate className="space-y-4">
            <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
              <div>
                <label
                  htmlFor="opt-auth-email"
                  className="mb-1.5 block text-xs font-semibold"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  Email
                </label>
                <input
                  id="opt-auth-email"
                  type="email"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                  placeholder="you@domain.com"
                  className="m3-pill-input h-11 w-full px-4 text-sm"
                />
              </div>
              <div>
                <label
                  htmlFor="opt-auth-password"
                  className="mb-1.5 block text-xs font-semibold"
                  style={{ color: 'var(--md-sys-color-on-surface-variant)' }}
                >
                  Password
                </label>
                <input
                  id="opt-auth-password"
                  type="password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="Enter password"
                  className="m3-pill-input h-11 w-full px-4 text-sm"
                />
              </div>
            </div>

            <button
              type="submit"
              disabled={authBusy}
              className="m3-btn-filled inline-flex h-10 items-center gap-2 px-5 text-sm font-semibold disabled:opacity-60"
            >
              <KeyRound className="h-4 w-4" aria-hidden="true" />
              <span>{authBusy ? 'Signing in...' : 'Sign In to Supabase'}</span>
            </button>
          </form>
        </section>
      </div>
    </div>
  );
}
