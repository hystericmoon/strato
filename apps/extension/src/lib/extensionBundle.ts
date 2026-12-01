import manifestRaw from '../../extension/manifest.json?raw';
import backgroundRaw from '../../extension/background.js?raw';
import popupHtmlRaw from '../../extension/popup.html?raw';
import popupJsRaw from '../../extension/popup.js?raw';
import optionsHtmlRaw from '../../extension/options.html?raw';
import optionsJsRaw from '../../extension/options.js?raw';
import m3TokensRaw from '../../extension/styles/m3-tokens.css?raw';
import storageRaw from '../../extension/lib/storage.js?raw';
import supabaseRaw from '../../extension/lib/supabase.js?raw';
import syncEngineRaw from '../../extension/lib/sync-engine.js?raw';
import imageCompressRaw from '../../extension/lib/image-compress.js?raw';
import icon16Url from '../../extension/icons/icon16.png?url';
import icon48Url from '../../extension/icons/icon48.png?url';
import icon128Url from '../../extension/icons/icon128.png?url';
import { buildZipArchive, type ZipEntryInput } from './zipBuilder';
import { getBakedSupabaseEnv, renderBakedEnvModule } from './bakedEnv';

export interface ExtensionSourceFile {
  path: string;
  language: 'json' | 'javascript' | 'html' | 'css';
  role: string;
  content: string;
}

const bakedEnv = getBakedSupabaseEnv();

export const EXTENSION_SOURCE_FILES: ExtensionSourceFile[] = [
  {
    path: 'manifest.json',
    language: 'json',
    role: 'Manifest V3 declaration, permissions, host_permissions, module worker, popup & options',
    content: manifestRaw,
  },
  {
    path: 'lib/env.js',
    language: 'javascript',
    role: bakedEnv.isConfigured
      ? `Permanently baked from AI Studio Secrets (${bakedEnv.projectHost}); full credentials included in ZIP export`
      : 'Permanently baked Supabase credentials module (configure SUPABASE_URL & SUPABASE_ANON_KEY in AI Studio Secrets)',
    content: renderBakedEnvModule(
      bakedEnv.supabaseUrl,
      bakedEnv.maskedAnonKey || ''
    ),
  },
  {
    path: 'background.js',
    language: 'javascript',
    role: 'MV3 module service worker: chrome.alarms, contextMenus image save, bookmark lock guards, async onMessage',
    content: backgroundRaw,
  },
  {
    path: 'lib/sync-engine.js',
    language: 'javascript',
    role: 'Topological nested collection sync, incremental link sync, deleted_at cleanup, Chrome bookmark seeder',
    content: syncEngineRaw,
  },
  {
    path: 'lib/supabase.js',
    language: 'javascript',
    role: 'Supabase REST/Auth/Storage client with automatic refresh_token JWT refresh and user_id media uploads',
    content: supabaseRaw,
  },
  {
    path: 'lib/storage.js',
    language: 'javascript',
    role: 'chrome.storage.local persistence for config, session, last_synced_at, sync_map, and TTL sync_lock',
    content: storageRaw,
  },
  {
    path: 'lib/image-compress.js',
    language: 'javascript',
    role: 'OffscreenCanvas + createImageBitmap compressor capping images to max 1600px WebP/JPEG',
    content: imageCompressRaw,
  },
  {
    path: 'popup.html',
    language: 'html',
    role: '400px Material Design 3 action popup markup',
    content: popupHtmlRaw,
  },
  {
    path: 'popup.js',
    language: 'javascript',
    role: 'Popup UI controller for active tab save, FilterChips, SYNC_NOW, and IMPORT_CHROME_BOOKMARKS',
    content: popupJsRaw,
  },
  {
    path: 'options.html',
    language: 'html',
    role: 'Material Design 3 extension options form (reads baked Supabase project from lib/env.js)',
    content: optionsHtmlRaw,
  },
  {
    path: 'options.js',
    language: 'javascript',
    role: 'Options controller for RLS email/password sign-in, JWT refresh, sync interval & folder name',
    content: optionsJsRaw,
  },
  {
    path: 'styles/m3-tokens.css',
    language: 'css',
    role: 'Material Design 3 Light/Dark tonal surface tokens, 16px/28px shapes, FilterChip & pill input styles',
    content: m3TokensRaw,
  },
];

async function fetchBinary(url: string): Promise<Uint8Array> {
  const res = await fetch(url);
  const buf = await res.arrayBuffer();
  return new Uint8Array(buf);
}

export async function downloadExtensionZip(): Promise<number> {
  const currentBaked = getBakedSupabaseEnv();
  const entries: ZipEntryInput[] = EXTENSION_SOURCE_FILES.map((file) => ({
    path: `strato-sphere-extension/${file.path}`,
    data:
      file.path === 'lib/env.js'
        ? renderBakedEnvModule(currentBaked.supabaseUrl, currentBaked.supabaseAnonKey)
        : file.content,
  }));

  const iconEntries = await Promise.all([
    fetchBinary(icon16Url).then((data) => ({ path: 'strato-sphere-extension/icons/icon16.png', data })),
    fetchBinary(icon48Url).then((data) => ({ path: 'strato-sphere-extension/icons/icon48.png', data })),
    fetchBinary(icon128Url).then((data) => ({ path: 'strato-sphere-extension/icons/icon128.png', data })),
  ]);

  const zipBytes = buildZipArchive([...entries, ...iconEntries]);
  const blob = new Blob([zipBytes.buffer as ArrayBuffer], { type: 'application/zip' });
  const objectUrl = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = objectUrl;
  anchor.download = 'strato-sphere-mv3-extension.zip';
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  setTimeout(() => URL.revokeObjectURL(objectUrl), 1000);
  return zipBytes.length;
}
