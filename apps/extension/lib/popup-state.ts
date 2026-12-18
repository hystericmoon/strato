export type PopupView = 'not-configured' | 'signed-out' | 'unsupported-page' | 'ready' | 'load-error';

export interface PopupInputs {
  /** null when the background state could not be loaded. */
  state: { configured: boolean; signedIn: boolean } | null;
  /** URL of the active tab, if the browser exposed one. */
  tabUrl: string | undefined;
}

/** Only plain web pages can be saved; chrome://, extension pages, about:, file: etc. cannot. */
export function isSavableUrl(url: string | undefined): boolean {
  if (!url) return false;
  try {
    const { protocol } = new URL(url);
    return protocol === 'http:' || protocol === 'https:';
  } catch {
    return false;
  }
}

/**
 * Decides which popup screen to show. Order matters: a build without Supabase can never
 * sign in, and a signed-out user must not be offered a form they cannot submit.
 */
export function selectPopupView({ state, tabUrl }: PopupInputs): PopupView {
  if (!state) return 'load-error';
  if (!state.configured) return 'not-configured';
  if (!state.signedIn) return 'signed-out';
  return isSavableUrl(tabUrl) ? 'ready' : 'unsupported-page';
}
