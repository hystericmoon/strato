import { createChromeStorageAdapter } from './lib/storage.js';
import { signInWithPassword } from './lib/supabase.js';
import { BAKED_SUPABASE_URL, BAKED_SUPABASE_ANON_KEY } from './lib/env.js';

const storage = createChromeStorageAdapter(chrome.storage.local);

const globalBanner = document.getElementById('globalBanner');
const themeSelect = document.getElementById('themeSelect');
const settingsForm = document.getElementById('settingsForm');
const bakedProjectHost = document.getElementById('bakedProjectHost');
const bakedEnvMeta = document.getElementById('bakedEnvMeta');
const syncIntervalInput = document.getElementById('syncIntervalInput');
const rootFolderInput = document.getElementById('rootFolderInput');

const authForm = document.getElementById('authForm');
const emailInput = document.getElementById('emailInput');
const passwordInput = document.getElementById('passwordInput');
const signInBtn = document.getElementById('signInBtn');
const sessionSummary = document.getElementById('sessionSummary');
const sessionEmail = document.getElementById('sessionEmail');
const sessionMeta = document.getElementById('sessionMeta');
const refreshJwtBtn = document.getElementById('refreshJwtBtn');
const signOutBtn = document.getElementById('signOutBtn');

function showBanner(message, variant = 'success') {
  if (!message) {
    globalBanner.classList.add('hidden');
    return;
  }
  globalBanner.textContent = message;
  globalBanner.className = `m3-banner ${variant === 'error' ? 'm3-banner-error' : 'm3-banner-success'}`;
}

function renderBakedEnv(config) {
  const url = BAKED_SUPABASE_URL || config.supabaseUrl || '';
  const key = BAKED_SUPABASE_ANON_KEY || config.supabaseAnonKey || '';
  if (url && key) {
    let host = url;
    try {
      host = new URL(url).host;
    } catch {
      // Keep raw url fallback
    }
    bakedProjectHost.textContent = host;
    const masked = key.length > 14 ? `${key.slice(0, 8)}••••••${key.slice(-4)}` : '••••••••';
    bakedEnvMeta.textContent = `Baked into extension · Anon key ${masked}`;
  } else {
    bakedProjectHost.textContent = 'Supabase credentials not baked';
    bakedEnvMeta.textContent =
      'Set SUPABASE_URL and SUPABASE_ANON_KEY in AI Studio Secrets, then re-download the ZIP.';
  }
}

function renderSession(session) {
  if (!session?.access_token) {
    sessionSummary.classList.add('hidden');
    return;
  }
  sessionSummary.classList.remove('hidden');
  sessionEmail.textContent = session.user?.email || 'Authenticated User';
  const exp = session.expires_at ? new Date(session.expires_at * 1000).toLocaleTimeString() : 'Unknown';
  sessionMeta.textContent = `user_id: ${session.user?.id || 'n/a'} · JWT expires ${exp}`;
}

async function hydrateOptions() {
  const [config, session] = await Promise.all([storage.getConfig(), storage.getSession()]);
  renderBakedEnv(config);
  syncIntervalInput.value = String(config.syncIntervalMinutes || 10);
  rootFolderInput.value = config.rootFolderName || 'Strato Sphere';
  themeSelect.value = config.theme || 'system';
  document.documentElement.setAttribute('data-theme', config.theme || 'system');
  renderSession(session);
}

themeSelect.addEventListener('change', async () => {
  const theme = themeSelect.value;
  document.documentElement.setAttribute('data-theme', theme);
  await storage.setConfig({ theme });
});

settingsForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const interval = Number.parseInt(syncIntervalInput.value, 10);
  const rootFolder = rootFolderInput.value.trim();

  if (!Number.isFinite(interval) || interval < 1) {
    showBanner('Sync interval must be at least 1 minute.', 'error');
    return;
  }
  if (!rootFolder) {
    showBanner('Root bookmark folder name cannot be empty.', 'error');
    return;
  }

  await storage.setConfig({
    syncIntervalMinutes: interval,
    rootFolderName: rootFolder,
  });

  showBanner(`Settings saved. Periodic sync scheduled every ${interval} minutes.`, 'success');
});

authForm.addEventListener('submit', async (event) => {
  event.preventDefault();
  const config = await storage.getConfig();
  const supabaseUrl = BAKED_SUPABASE_URL || config.supabaseUrl;
  const supabaseAnonKey = BAKED_SUPABASE_ANON_KEY || config.supabaseAnonKey;

  if (!supabaseUrl || !supabaseAnonKey) {
    showBanner(
      'Supabase credentials are not baked into this extension build. Configure SUPABASE_URL and SUPABASE_ANON_KEY in AI Studio Secrets and re-export.',
      'error'
    );
    return;
  }

  signInBtn.disabled = true;
  signInBtn.textContent = 'Signing in...';

  try {
    const session = await signInWithPassword({
      supabaseUrl,
      supabaseAnonKey,
      email: emailInput.value.trim(),
      password: passwordInput.value,
    });
    await storage.setSession(session);
    passwordInput.value = '';
    renderSession(session);
    showBanner(`Signed in as ${session.user.email}. Access & refresh tokens stored locally.`, 'success');
  } catch (err) {
    showBanner(err instanceof Error ? err.message : 'Sign-in failed.', 'error');
  } finally {
    signInBtn.disabled = false;
    signInBtn.textContent = 'Sign In to Supabase';
  }
});

refreshJwtBtn.addEventListener('click', async () => {
  refreshJwtBtn.disabled = true;
  const res = await chrome.runtime.sendMessage({ type: 'REFRESH_SESSION' });
  refreshJwtBtn.disabled = false;
  if (res?.ok) {
    renderSession(res.session);
    showBanner('Refreshed Supabase JWT using refresh_token.', 'success');
  } else {
    showBanner(res?.error || 'Could not refresh JWT.', 'error');
  }
});

signOutBtn.addEventListener('click', async () => {
  await storage.setSession(null);
  renderSession(null);
  showBanner('Signed out and cleared local auth session.', 'success');
});

hydrateOptions();
