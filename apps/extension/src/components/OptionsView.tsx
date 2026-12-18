import { useEffect, useState, type FormEvent } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  KeyRound,
  Lock,
  LogOut,
  RefreshCw,
  Save,
} from 'lucide-react';
import type { ExtensionConfig, RuntimeSnapshot } from '../lib/hubRuntime';

interface OptionsViewProps {
  snapshot: RuntimeSnapshot;
  isDark: boolean;
  onSaveConfig: (partial: Partial<ExtensionConfig>) => Promise<void>;
  onSignIn: (email: string, password: string) => Promise<void>;
  onSignOut: () => Promise<void>;
  onRefreshJwt: () => Promise<void>;
}

export function OptionsView({
  snapshot,
  isDark,
  onSaveConfig,
  onSignIn,
  onSignOut,
  onRefreshJwt,
}: OptionsViewProps) {
  const [syncInterval, setSyncInterval] = useState(String(snapshot.config.syncIntervalMinutes));
  const [rootFolderName, setRootFolderName] = useState(snapshot.config.rootFolderName);
  const [theme, setTheme] = useState<'light' | 'dark'>(isDark ? 'dark' : 'light');

  const [email, setEmail] = useState(snapshot.session?.user?.email || '');
  const [password, setPassword] = useState('');

  const [banner, setBanner] = useState<{ kind: 'success' | 'error'; text: string } | null>(null);
  const [authBusy, setAuthBusy] = useState(false);

  const { bakedEnv } = snapshot;

  useEffect(() => {
    setTheme(isDark ? 'dark' : 'light');
  }, [isDark]);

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
      syncIntervalMinutes: intervalNum,
      rootFolderName: trimmedRoot,
      theme,
    });

    setBanner({
      kind: 'success',
      text: `Saved settings. Periodic sync scheduled every ${intervalNum} min under "${trimmedRoot}".`,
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
      await onSignIn(email.trim(), password);
      setPassword('');
      setBanner({
        kind: 'success',
        text: `Signed in as ${email.trim()}. Access JWT and refresh_token stored locally.`,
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
      text: 'Cleared Supabase session tokens from local storage.',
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
    <div className="mx-auto max-w-6xl px-4 py-8 sm:px-6 sm:py-10">
      <div className="mb-8 max-w-2xl">
        <h1 className="text-[clamp(1.75rem,3vw,2.35rem)] font-semibold leading-[1.15] tracking-[-0.03em]">
          Extension Options
        </h1>
        <p className="mt-2.5 text-[15px] leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
          Configure periodic sync cadence, root bookmark folder name, surface theme, and Row Level
          Security (RLS) authentication against your baked Supabase project.
        </p>
      </div>

      {banner && (
        <div
          role="status"
          className="mb-8 flex items-start gap-2.5 rounded-xl border px-4 py-3 text-sm"
          style={{
            backgroundColor:
              banner.kind === 'error' ? 'var(--status-error-bg)' : 'var(--status-success-bg)',
            borderColor:
              banner.kind === 'error'
                ? 'var(--status-error-border)'
                : 'var(--status-success-border)',
            color:
              banner.kind === 'error' ? 'var(--status-error-fg)' : 'var(--status-success-fg)',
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

      <div className="divide-y" style={{ borderColor: 'var(--border-subtle)' }}>
        {/* Row 1: Baked Environment & Sync Schedule */}
        <section
          aria-label="Baked Supabase Project and Sync Schedule"
          className="grid grid-cols-1 gap-6 pb-10 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-12"
        >
          <div>
            <h2 className="text-base font-semibold tracking-tight">Environment and Sync</h2>
            <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Project credentials are injected at build time via AI Studio Secrets and bundled into
              every exported ZIP archive.
            </p>
            <div
              className="mt-3 inline-flex items-center gap-1.5 font-mono text-xs"
              style={{ color: 'var(--text-muted)' }}
            >
              <Lock className="h-3.5 w-3.5" aria-hidden="true" />
              <span>Baked into lib/env.js</span>
            </div>
          </div>

          <div className="ds-panel overflow-hidden rounded-2xl">
            <div
              className="border-b px-5 py-4"
              style={{
                borderColor: 'var(--border-subtle)',
                backgroundColor: 'var(--bg-surface-subtle)',
              }}
              data-testid="baked-env-status"
            >
              {bakedEnv.isConfigured ? (
                <div className="space-y-1">
                  <div className="flex items-center gap-2 text-sm font-medium">
                    <CheckCircle2
                      className="h-4 w-4 shrink-0"
                      style={{ color: 'var(--status-success-fg)' }}
                      aria-hidden="true"
                    />
                    <span className="font-mono">{bakedEnv.projectHost}</span>
                  </div>
                  <p className="font-mono text-xs" style={{ color: 'var(--text-muted)' }}>
                    Anon key: {bakedEnv.maskedAnonKey} · Baked into app and ZIP export
                  </p>
                </div>
              ) : (
                <div className="space-y-1.5">
                  <div className="text-sm font-semibold">Waiting for AI Studio Project Secrets</div>
                  <p className="text-xs leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
                    Open Settings &gt; Secrets in AI Studio and add{' '}
                    <code className="font-mono">SUPABASE_URL</code> and{' '}
                    <code className="font-mono">SUPABASE_ANON_KEY</code>. They are baked into this
                    workspace and exported inside <code className="font-mono">lib/env.js</code>.
                  </p>
                </div>
              )}
            </div>

            <form onSubmit={handleSettingsSubmit} noValidate className="space-y-5 p-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-3">
                <div>
                  <label
                    htmlFor="opt-sync-interval"
                    className="mb-1.5 block text-xs font-medium"
                    style={{ color: 'var(--text-secondary)' }}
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
                    className="ds-input h-10 w-full px-3 font-mono text-sm tabular-nums"
                  />
                </div>

                <div>
                  <label
                    htmlFor="opt-root-folder"
                    className="mb-1.5 block text-xs font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Root Bookmark Folder
                  </label>
                  <input
                    id="opt-root-folder"
                    type="text"
                    value={rootFolderName}
                    onChange={(e) => setRootFolderName(e.target.value)}
                    placeholder="Strato Sphere"
                    className="ds-input h-10 w-full px-3 text-sm"
                  />
                </div>

                <div>
                  <label
                    htmlFor="opt-theme"
                    className="mb-1.5 block text-xs font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Surface Theme
                  </label>
                  <select
                    id="opt-theme"
                    value={theme}
                    onChange={(e) => {
                      const next = e.target.value as 'light' | 'dark';
                      setTheme(next);
                      onSaveConfig({ theme: next });
                    }}
                    className="ds-input h-10 w-full px-3 text-sm"
                    style={{ colorScheme: isDark ? 'dark' : 'light' }}
                  >
                    <option value="dark">Dark</option>
                    <option value="light">Light</option>
                  </select>
                </div>
              </div>

              <div
                className="flex justify-end border-t pt-4"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <button
                  type="submit"
                  className="ds-btn-primary inline-flex min-h-11 items-center gap-2 px-4 text-xs font-semibold sm:h-9 sm:min-h-0"
                >
                  <Save className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>Save Settings</span>
                </button>
              </div>
            </form>
          </div>
        </section>

        {/* Row 2: Supabase User Authentication */}
        <section
          aria-label="Supabase User Session"
          className="grid grid-cols-1 gap-6 pt-10 lg:grid-cols-[280px_minmax(0,1fr)] lg:gap-12"
          style={{ borderColor: 'var(--border-subtle)' }}
        >
          <div>
            <h2 className="text-base font-semibold tracking-tight">Supabase Session (RLS)</h2>
            <p className="mt-1.5 text-sm leading-relaxed" style={{ color: 'var(--text-secondary)' }}>
              Sign in with your Supabase account to obtain an access JWT and automatic refresh
              token stored in local extension storage.
            </p>
          </div>

          <div className="ds-panel overflow-hidden rounded-2xl">
            {snapshot.session ? (
              <div
                className="flex flex-wrap items-center justify-between gap-4 border-b px-5 py-4"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface-subtle)',
                }}
              >
                <div className="min-w-0">
                  <div className="text-sm font-medium">{snapshot.session.user.email}</div>
                  <div
                    className="mt-0.5 truncate font-mono text-xs tabular-nums"
                    style={{ color: 'var(--text-muted)' }}
                  >
                    user_id: {snapshot.session.user.id} · JWT expires {expiryText}
                  </div>
                </div>
                <div className="flex flex-wrap items-center gap-2">
                  <button
                    type="button"
                    onClick={handleRefreshToken}
                    disabled={authBusy}
                    className="ds-btn-secondary inline-flex min-h-11 items-center gap-1.5 px-3 text-xs font-medium whitespace-nowrap disabled:opacity-60 sm:h-8 sm:min-h-0"
                  >
                    <RefreshCw className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Refresh JWT</span>
                  </button>
                  <button
                    type="button"
                    onClick={handleSignOutClick}
                    disabled={authBusy}
                    className="ds-btn-ghost inline-flex min-h-11 items-center gap-1.5 px-3 text-xs font-medium whitespace-nowrap disabled:opacity-60 sm:h-8 sm:min-h-0"
                  >
                    <LogOut className="h-3.5 w-3.5" aria-hidden="true" />
                    <span>Sign Out</span>
                  </button>
                </div>
              </div>
            ) : (
              <div
                className="border-b px-5 py-3.5 text-xs"
                style={{
                  borderColor: 'var(--border-subtle)',
                  backgroundColor: 'var(--bg-surface-subtle)',
                  color: 'var(--text-secondary)',
                }}
              >
                No active user session. Sign in below to enable authenticated bookmark and media
                sync.
              </div>
            )}

            <form onSubmit={handleAuthSubmit} noValidate className="space-y-5 p-5">
              <div className="grid grid-cols-1 gap-4 sm:grid-cols-2">
                <div>
                  <label
                    htmlFor="opt-auth-email"
                    className="mb-1.5 block text-xs font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Email
                  </label>
                  <input
                    id="opt-auth-email"
                    type="email"
                    value={email}
                    onChange={(e) => setEmail(e.target.value)}
                    placeholder="email@example.com"
                    className="ds-input h-10 w-full px-3 text-sm"
                  />
                </div>
                <div>
                  <label
                    htmlFor="opt-auth-password"
                    className="mb-1.5 block text-xs font-medium"
                    style={{ color: 'var(--text-secondary)' }}
                  >
                    Password
                  </label>
                  <input
                    id="opt-auth-password"
                    type="password"
                    value={password}
                    onChange={(e) => setPassword(e.target.value)}
                    placeholder="Enter password"
                    className="ds-input h-10 w-full px-3 text-sm"
                  />
                </div>
              </div>

              <div
                className="flex justify-end border-t pt-4"
                style={{ borderColor: 'var(--border-subtle)' }}
              >
                <button
                  type="submit"
                  disabled={authBusy}
                  className="ds-btn-primary inline-flex min-h-11 items-center gap-2 px-4 text-xs font-semibold disabled:opacity-60 sm:h-9 sm:min-h-0"
                >
                  <KeyRound className="h-3.5 w-3.5" aria-hidden="true" />
                  <span>{authBusy ? 'Signing in...' : 'Sign In to Supabase'}</span>
                </button>
              </div>
            </form>
          </div>
        </section>
      </div>
    </div>
  );
}
