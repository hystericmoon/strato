import { createClient, type SupabaseClient } from '@supabase/supabase-js';
import type { Database } from '@strato/shared';

export type StratoClient = SupabaseClient<Database>;

export interface SupabaseInitResult {
  client: StratoClient | null;
  configError: string | null;
}

function clean(value: string | undefined): string {
  return (value || '').trim().replace(/^["']|["']$/g, '');
}

function isHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

/** Builds the Supabase client from VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY only. */
export function initSupabase(env: Record<string, string | undefined> = import.meta.env): SupabaseInitResult {
  const url = clean(env.VITE_SUPABASE_URL);
  const anonKey = clean(env.VITE_SUPABASE_ANON_KEY);

  const missing = [!url && 'VITE_SUPABASE_URL', !anonKey && 'VITE_SUPABASE_ANON_KEY'].filter(Boolean);
  if (missing.length > 0) {
    return { client: null, configError: `Missing ${missing.join(' and ')}.` };
  }
  if (!isHttpUrl(url)) {
    return {
      client: null,
      configError: /^(sb_|eyJ)/i.test(url)
        ? 'VITE_SUPABASE_URL contains a key instead of your Project URL. Set it to https://<project-ref>.supabase.co.'
        : 'VITE_SUPABASE_URL must be a valid http(s) Project URL.',
    };
  }

  try {
    const client = createClient<Database>(url, anonKey, {
      auth: { persistSession: true, autoRefreshToken: true, detectSessionInUrl: true },
    });
    return { client, configError: null };
  } catch (err) {
    return {
      client: null,
      configError: err instanceof Error ? err.message : 'Could not initialize the Supabase client.',
    };
  }
}
