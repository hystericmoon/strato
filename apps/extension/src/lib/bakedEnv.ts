/**
 * Resolves SUPABASE_URL and SUPABASE_ANON_KEY baked from AI Studio Project Secrets.
 */

declare const __BAKED_SUPABASE_URL__: string | undefined;
declare const __BAKED_SUPABASE_ANON_KEY__: string | undefined;

export interface BakedSupabaseEnv {
  supabaseUrl: string;
  supabaseAnonKey: string;
  isConfigured: boolean;
  projectHost: string | null;
  maskedAnonKey: string | null;
}

function isPlaceholder(value: string): boolean {
  const normalized = value.trim().toUpperCase();
  return (
    !normalized ||
    normalized === 'MY_SUPABASE_URL' ||
    normalized === 'MY_SUPABASE_ANON_KEY' ||
    normalized.startsWith('YOUR_') ||
    normalized.startsWith('<')
  );
}

export function resolveBakedSupabaseEnv(
  rawUrl?: string,
  rawAnonKey?: string
): BakedSupabaseEnv {
  const urlCandidate = String(rawUrl || '').trim().replace(/\/+$/, '');
  const keyCandidate = String(rawAnonKey || '').trim();

  let validUrl = '';
  let projectHost: string | null = null;
  if (!isPlaceholder(urlCandidate) && urlCandidate.startsWith('https://')) {
    try {
      const parsed = new URL(urlCandidate);
      validUrl = urlCandidate;
      projectHost = parsed.host;
    } catch {
      validUrl = '';
    }
  }

  const validKey = isPlaceholder(keyCandidate) ? '' : keyCandidate;
  const isConfigured = Boolean(validUrl && validKey);

  const maskedAnonKey = validKey
    ? validKey.length > 14
      ? `${validKey.slice(0, 8)}••••••${validKey.slice(-4)}`
      : '••••••••••••'
    : null;

  return {
    supabaseUrl: validUrl,
    supabaseAnonKey: validKey,
    isConfigured,
    projectHost,
    maskedAnonKey,
  };
}

export function getBakedSupabaseEnv(): BakedSupabaseEnv {
  const url =
    typeof __BAKED_SUPABASE_URL__ !== 'undefined' ? __BAKED_SUPABASE_URL__ : '';
  const key =
    typeof __BAKED_SUPABASE_ANON_KEY__ !== 'undefined'
      ? __BAKED_SUPABASE_ANON_KEY__
      : '';
  return resolveBakedSupabaseEnv(url, key);
}

export function renderBakedEnvModule(
  supabaseUrl: string,
  supabaseAnonKey: string
): string {
  return `/**
 * Permanently baked Supabase project credentials injected at build/export time
 * from AI Studio Project Secrets (SUPABASE_URL & SUPABASE_ANON_KEY).
 */

export const BAKED_SUPABASE_URL = ${JSON.stringify(supabaseUrl || '')};
export const BAKED_SUPABASE_ANON_KEY = ${JSON.stringify(supabaseAnonKey || '')};
`;
}
