interface SetupErrorProps {
  message: string;
}

/** Shown instead of the app when the Supabase env vars are missing or invalid. */
export function SetupError({ message }: SetupErrorProps) {
  return (
    <main className="min-h-screen bg-[var(--bg-canvas)] text-[var(--text-primary)] flex items-center justify-center p-6">
      <div
        role="alert"
        className="w-full max-w-lg rounded-2xl bg-[var(--bg-surface)] border border-[var(--border-subtle)] shadow-[var(--shadow-card)] p-7 space-y-4"
      >
        <h1 className="studio-heading-md">Strato is not configured</h1>
        <p className="text-sm text-[var(--danger-text)]">{message}</p>
        <p className="text-sm text-[var(--text-secondary)]">
          Copy <code className="font-mono-code">apps/web/.env.example</code> to{' '}
          <code className="font-mono-code">apps/web/.env.local</code>, set your Supabase project
          values, then restart the dev server (or rebuild):
        </p>
        <pre
          tabIndex={0}
          aria-label="Environment variables"
          className="font-mono-code text-xs rounded-lg bg-[var(--bg-subtle)] border border-[var(--border-subtle)] p-3 overflow-x-auto">
{`VITE_SUPABASE_URL=https://<project-ref>.supabase.co
VITE_SUPABASE_ANON_KEY=<anon or publishable key>`}
        </pre>
      </div>
    </main>
  );
}
