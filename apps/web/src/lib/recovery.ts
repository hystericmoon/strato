/**
 * Password reset: what the address said at start-up, and whether this tab still owes a new
 * password. No Supabase or DOM access, so it can run before the client exists.
 */
export type AuthLink = 'none' | 'recovery' | 'error';

export interface StartUrl {
  /** What an emailed link left in the address. */
  link: AuthLink;
  /** `/?reset=1`: open the "Reset your password" form. */
  resetRequested: boolean;
}

const ERROR_PARAMS = ['error', 'error_code', 'error_description'];

export function parseStartUrl(href: string): StartUrl {
  const url = new URL(href);
  const hash = new URLSearchParams(url.hash.slice(1));
  const failed = ERROR_PARAMS.some((key) => hash.has(key) || url.searchParams.has(key));
  const recovery = hash.get('type') === 'recovery' && hash.has('access_token');
  return {
    link: failed ? 'error' : recovery ? 'recovery' : 'none',
    resetRequested: url.searchParams.get('reset') === '1',
  };
}

/** The address without `reset`, relative to the origin, for history.replaceState. */
export function stripResetParam(href: string): string {
  const url = new URL(href);
  url.searchParams.delete('reset');
  return `${url.pathname}${url.search}${url.hash}`;
}

/** The address without an emailed link's tokens or errors. Only for addresses that carry them. */
export function stripAuthParams(href: string): string {
  const url = new URL(href);
  for (const key of ERROR_PARAMS) url.searchParams.delete(key);
  url.searchParams.delete('sb');
  return `${url.pathname}${url.search}`;
}

type Store = Pick<Storage, 'getItem' | 'setItem' | 'removeItem'>;

export const RECOVERY_KEY = 'strato-password-recovery';

function tabStorage(): Store | null {
  try {
    return window.sessionStorage;
  } catch {
    return null;
  }
}

/** The id of the user who opened a reset link in this tab and has not finished, or null. */
export function readRecovery(store: Store | null = tabStorage()): string | null {
  try {
    return store?.getItem(RECOVERY_KEY) || null;
  } catch {
    return null;
  }
}

export function saveRecovery(userId: string, store: Store | null = tabStorage()): void {
  try {
    store?.setItem(RECOVERY_KEY, userId);
  } catch {
    // Storage unavailable: a reload goes to the library.
  }
}

export function clearRecovery(store: Store | null = tabStorage()): void {
  try {
    store?.removeItem(RECOVERY_KEY);
  } catch {
    // Storage unavailable: nothing was saved.
  }
}
