export const SUPABASE_URL: string = import.meta.env.WXT_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY: string = import.meta.env.WXT_SUPABASE_ANON_KEY ?? '';
export const WEB_APP_URL: string = import.meta.env.WXT_WEB_APP_URL ?? '';

/** The web app's base URL without a trailing slash, or null when unset or not http(s). */
export function webAppUrl(raw: string = WEB_APP_URL): string | null {
  try {
    const url = new URL(raw);
    if (url.protocol !== 'http:' && url.protocol !== 'https:') return null;
    return `${url.origin}${url.pathname.replace(/\/+$/, '')}`;
  } catch {
    return null;
  }
}

/** The web app's "Reset your password" form, or null without a web app. */
export function passwordResetUrl(raw: string = WEB_APP_URL): string | null {
  const base = webAppUrl(raw);
  return base ? `${base}/?reset=1` : null;
}

export function supabaseHost(url: string = SUPABASE_URL): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}
