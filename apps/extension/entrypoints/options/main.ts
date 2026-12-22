import { passwordResetUrl, SUPABASE_ANON_KEY, SUPABASE_URL, supabaseHost } from '@/lib/env';
import { send, type Failure, type StateResponse } from '@/lib/messages';
import { createStorage, DEFAULT_ROOT_FOLDER, type Theme } from '@/lib/storage';
import type { SessionSummary } from '@/lib/types';
import { $, applyTheme, setStatus, withBusy } from '@/lib/ui';

const storage = createStorage();

const notices = $<HTMLDivElement>('notices');
const themeRadios = document.querySelectorAll<HTMLInputElement>('input[name=theme]');
const importBtn = $<HTMLButtonElement>('importBtn');
const importNotices = $<HTMLDivElement>('importNotices');
const settingsForm = $<HTMLFormElement>('settingsForm');
const intervalInput = $<HTMLInputElement>('syncIntervalInput');
const rootInput = $<HTMLInputElement>('rootFolderInput');
const authForm = $<HTMLFormElement>('authForm');
const emailInput = $<HTMLInputElement>('emailInput');
const passwordInput = $<HTMLInputElement>('passwordInput');
const signInBtn = $<HTMLButtonElement>('signInBtn');
const sessionSummary = $<HTMLDivElement>('sessionSummary');
const sessionEmail = $<HTMLElement>('sessionEmail');
const sessionMeta = $<HTMLDivElement>('sessionMeta');
const refreshBtn = $<HTMLButtonElement>('refreshBtn');
const signOutBtn = $<HTMLButtonElement>('signOutBtn');

const say = (text: string, variant: 'success' | 'error' = 'success') => setStatus(notices, text, variant);
const failure = (res: unknown, fallback: string) => (res as Failure).error || fallback;

function renderProject() {
  const host = SUPABASE_URL && SUPABASE_ANON_KEY ? supabaseHost() : null;
  $('projectHost').textContent = host ?? 'Not configured';
  if (!host) say('This build has no Supabase project. Set WXT_SUPABASE_URL and WXT_SUPABASE_ANON_KEY and rebuild.', 'error');
}

function renderSession(session: SessionSummary | null) {
  sessionSummary.hidden = !session;
  authForm.hidden = Boolean(session);
  if (!session) return;
  sessionEmail.textContent = session.email || 'Signed in';
  const expires = session.expiresAt ? new Date(session.expiresAt * 1000).toLocaleTimeString() : 'unknown';
  sessionMeta.textContent = `Access token renews automatically \u00b7 current one expires ${expires}`;
}

async function hydrate() {
  renderProject();
  const res = await send<StateResponse>({ type: 'GET_STATE' });
  if (res.ok) {
    const state = res as StateResponse;
    intervalInput.value = String(state.config.syncIntervalMinutes);
    rootInput.value = state.config.rootFolderName;
    themeRadios.forEach((r) => (r.checked = r.value === state.config.theme));
    applyTheme(state.config.theme);
    renderSession(state.session);
  } else {
    intervalInput.value = '10';
    rootInput.value = DEFAULT_ROOT_FOLDER;
    say(failure(res, 'Could not load settings.'), 'error');
  }
}

themeRadios.forEach((radio) =>
  radio.addEventListener('change', async () => {
    if (!radio.checked) return;
    const theme = radio.value as Theme;
    applyTheme(theme);
    await storage.setConfig({ theme });
  }),
);

importBtn.addEventListener('click', async () => {
  setStatus(importNotices, 'Importing your Chrome bookmarks\u2026');
  const res = await withBusy(importBtn, 'Importing\u2026', () =>
    send<{ ok: true; importedCollections: number; importedBookmarks: number }>({ type: 'IMPORT_CHROME_BOOKMARKS' }),
  );
  if (res.ok) {
    const r = res as { importedCollections: number; importedBookmarks: number };
    setStatus(importNotices, `Imported ${r.importedCollections} folders and ${r.importedBookmarks} bookmarks.`);
  } else setStatus(importNotices, failure(res, 'Import failed.'), 'error');
});

settingsForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const interval = Number.parseInt(intervalInput.value, 10);
  const root = rootInput.value.trim();
  if (!Number.isFinite(interval) || interval < 1 || interval > 1440) return say('Sync interval must be between 1 and 1440 minutes.', 'error');
  if (!root) return say('Root bookmark folder name cannot be empty.', 'error');
  await storage.setConfig({ syncIntervalMinutes: interval, rootFolderName: root });
  say(`Settings saved. Syncing every ${interval} minutes; the folder is renamed on the next sync.`);
});

authForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const res = await withBusy(signInBtn, 'Signing in\u2026', () =>
    send<{ ok: true; session: SessionSummary }>({ type: 'SIGN_IN', email: emailInput.value, password: passwordInput.value }),
  );
  if (res.ok) {
    passwordInput.value = '';
    const { session } = res as { session: SessionSummary };
    renderSession(session);
    say(`Signed in as ${session.email}.`);
    void send({ type: 'SYNC_NOW' });
  } else say(failure(res, 'Sign-in failed.'), 'error');
});

refreshBtn.addEventListener('click', async () => {
  const res = await withBusy(refreshBtn, 'Refreshing\u2026', () => send<{ ok: true; session: SessionSummary }>({ type: 'REFRESH_SESSION' }));
  if (res.ok) {
    renderSession((res as { session: SessionSummary }).session);
    say('Session refreshed.');
  } else say(failure(res, 'Could not refresh the session.'), 'error');
});

signOutBtn.addEventListener('click', async () => {
  const res = await send({ type: 'SIGN_OUT' });
  if (res.ok) {
    renderSession(null);
    emailInput.focus();
    say('Signed out.');
  } else say(failure(res, 'Could not sign out.'), 'error');
});

const resetUrl = passwordResetUrl();
if (resetUrl) {
  $<HTMLAnchorElement>('forgotLink').href = resetUrl;
  $('forgotRow').hidden = false;
}

void hydrate();
