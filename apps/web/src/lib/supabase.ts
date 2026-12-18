import { createClient, type SupabaseClient } from '@supabase/supabase-js';

export interface SupabaseInitResult {
  client: SupabaseClient | null;
  isConfigured: boolean;
  configError: string | null;
}

let cachedPromise: Promise<SupabaseInitResult> | null = null;

function cleanEnvValue(value: string | undefined): string {
  return (value || '').trim().replace(/^["']|["']$/g, '');
}

function isValidHttpUrl(value: string): boolean {
  try {
    const parsed = new URL(value);
    return parsed.protocol === 'http:' || parsed.protocol === 'https:';
  } catch {
    return false;
  }
}

function readBuildTimeEnv(): { url: string; anonKey: string; configError: string | null } {
  const env = import.meta.env as Record<string, string | undefined>;
  const rawUrl = cleanEnvValue(env.VITE_SUPABASE_URL);
  const anonKey = cleanEnvValue(env.VITE_SUPABASE_ANON_KEY);

  if (rawUrl && !isValidHttpUrl(rawUrl)) {
    const looksLikeKey = /^(sb_|eyJ)/i.test(rawUrl);
    return {
      url: '',
      anonKey,
      configError: looksLikeKey
        ? 'VITE_SUPABASE_URL appears to contain a publishable/anon key instead of your Project URL. Set it to https://<project-ref>.supabase.co.'
        : 'VITE_SUPABASE_URL must be a valid https:// Project URL.',
    };
  }

  return { url: rawUrl, anonKey, configError: null };
}

async function resolveRuntimeEnv(): Promise<{
  url: string;
  anonKey: string;
  configError: string | null;
}> {
  const buildEnv = readBuildTimeEnv();
  if (buildEnv.url && buildEnv.anonKey) {
    return buildEnv;
  }

  try {
    const res = await fetch('/api/config', { cache: 'no-store' });
    if (!res.ok) return buildEnv;
    const data = (await res.json()) as {
      supabaseUrl?: string;
      supabaseAnonKey?: string;
      configError?: string | null;
    };
    const runtimeUrl = cleanEnvValue(data.supabaseUrl);
    const runtimeKey = cleanEnvValue(data.supabaseAnonKey) || buildEnv.anonKey;
    return {
      url: isValidHttpUrl(runtimeUrl) ? runtimeUrl : '',
      anonKey: runtimeKey,
      configError: data.configError || buildEnv.configError || null,
    };
  } catch {
    return buildEnv;
  }
}

/**
 * Resolves the Supabase client from VITE_SUPABASE_URL / VITE_SUPABASE_ANON_KEY
 * or server-side SUPABASE_URL / SUPABASE_ANON_KEY via `/api/config`.
 * Validates URL syntax and never throws an unhandled error on misconfigured env vars.
 */
export function initSupabase(): Promise<SupabaseInitResult> {
  if (!cachedPromise) {
    cachedPromise = resolveRuntimeEnv().then(({ url, anonKey, configError }) => {
      if (!url || !anonKey) {
        return { client: null, isConfigured: false, configError };
      }

      try {
        const client = createClient(url, anonKey, {
          auth: {
            persistSession: true,
            autoRefreshToken: true,
            detectSessionInUrl: true,
          },
        });
        return { client, isConfigured: true, configError: null };
      } catch (err) {
        return {
          client: null,
          isConfigured: false,
          configError:
            err instanceof Error
              ? err.message
              : 'Could not initialize Supabase client with the configured secrets.',
        };
      }
    });
  }
  return cachedPromise;
}
