import { defineConfig } from 'wxt';

// Extra host permission when the Supabase project is not on *.supabase.co (self-hosted).
function supabaseHostPermission(): string[] {
  const raw = process.env.WXT_SUPABASE_URL;
  if (!raw) return [];
  try {
    const url = new URL(raw);
    if (url.hostname.endsWith('.supabase.co')) return [];
    return [`${url.protocol}//${url.host}/*`];
  } catch {
    return [];
  }
}

export default defineConfig({
  srcDir: '.',
  manifest: {
    name: 'Strato',
    description: 'Save pages and images to Strato and mirror your collections as Chrome bookmarks.',
    permissions: ['bookmarks', 'storage', 'alarms', 'activeTab', 'scripting', 'contextMenus', 'notifications', 'sidePanel'],
    // sidePanel.open() arrived in Chrome 116.
    minimum_chrome_version: '116',
    // No default key: the obvious ones are taken, so people choose their own in chrome://extensions/shortcuts.
    commands: { 'find-in-strato': { description: 'Find in Strato' } },
    host_permissions: ['https://*.supabase.co/*', ...supabaseHostPermission()],
    optional_host_permissions: ['<all_urls>'],
    icons: { 16: 'icons/icon16.png', 48: 'icons/icon48.png', 128: 'icons/icon128.png' },
    action: {
      default_title: 'Strato',
      default_icon: { 16: 'icons/icon16.png', 48: 'icons/icon48.png', 128: 'icons/icon128.png' },
    },
  },
  webExt: { disabled: true },
});
