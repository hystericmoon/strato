export const SUPABASE_URL: string = import.meta.env.WXT_SUPABASE_URL ?? '';
export const SUPABASE_ANON_KEY: string = import.meta.env.WXT_SUPABASE_ANON_KEY ?? '';

export function supabaseHost(url: string = SUPABASE_URL): string | null {
  try {
    return new URL(url).host;
  } catch {
    return null;
  }
}
