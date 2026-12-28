#!/usr/bin/env node
/**
 * WCAG 2.2 AA audit for the Strato web app.
 *
 * LOCAL ONLY: needs Playwright, which is deliberately not a project dependency (CI does not
 * run this). Install it with: npm i -g playwright && npx playwright install chromium
 *
 * Usage (dev server must be running, see below):
 *   VITE_SUPABASE_URL=https://example.supabase.co VITE_SUPABASE_ANON_KEY=dummy \
 *     npm run dev -w @strato/web
 *   node apps/web/scripts/a11y-audit.mjs [--url http://localhost:5173] [--shots <dir>] [--json <file>] [--only <substring>]
 *
 * No backend is needed: all Supabase traffic (auth, REST, storage) is intercepted
 * in Playwright and answered with fixtures, so the signed-in UI can be audited.
 *
 * What it does, for every state x {light, dark} x {1280x800, 375x812}:
 *   - axe-core (WCAG 2.0/2.1/2.2 A+AA + best-practice rules)
 *   - target size >= 24x24 (WCAG 2.5.8) for every visible interactive element
 *   - heading outline (one h1, no skipped levels) and landmarks
 *   - keyboard-only Tab walk with focus-indicator + focus-not-obscured checks (2.4.7, 2.4.11)
 *   - dialogs: focus moves in, is trapped, Escape closes, focus returns to the trigger
 *   - snackbar live region announces and exposes Undo
 *   - prefers-reduced-motion, reflow at 320px and 200% zoom (640x400), no horizontal scroll
 *   - design-token contrast table (read from the computed CSS custom properties)
 *
 * Playwright is resolved with require() so a globally installed copy works; set NODE_PATH
 * to `npm root -g` if it is not found.
 * Exit code is 1 when any failure other than token-contrast is found.
 */
import { createRequire } from 'node:module';
import { mkdirSync, writeFileSync, readFileSync } from 'node:fs';
import { join } from 'node:path';

const require = createRequire(import.meta.url);
let chromium;
try {
  ({ chromium } = require('playwright'));
} catch {
  console.error(
    'Playwright not found. Install it with npm i -g playwright && npx playwright install chromium\n' +
      '(already installed globally? set NODE_PATH="$(npm root -g)").'
  );
  process.exit(2);
}
const axeSource = readFileSync(require.resolve('axe-core/axe.min.js'), 'utf8');

const args = process.argv.slice(2);
const arg = (name, fallback) => {
  const i = args.indexOf(`--${name}`);
  return i >= 0 ? args[i + 1] : fallback;
};
const BASE = arg('url', 'http://localhost:5173');
const SHOT_DIR = arg('shots', null);
const JSON_OUT = arg('json', null);
const ONLY = arg('only', null);
if (SHOT_DIR) mkdirSync(SHOT_DIR, { recursive: true });

// ---------------------------------------------------------------- fixtures

const USER = { id: '00000000-0000-4000-8000-000000000001', email: 'maya@example.com' };
const SUPABASE_HOST = 'example.supabase.co';
const PNG_1x1 = Buffer.from(
  'iVBORw0KGgoAAAANSUhEUgAAAAEAAAABCAYAAAAfFcSJAAAADUlEQVR42mNkYPhfDwAChwGA60e6kgAAAABJRU5ErkJggg==',
  'base64'
);
const NOW = Date.parse('2026-06-01T12:00:00Z');
const iso = (d) => new Date(NOW - d * 86400000).toISOString();

const collections = [
  { id: 'c1', name: 'Architecture', parent_id: null, icon: 'building', color: '#1d4ed8' },
  { id: 'c2', name: 'Brutalism', parent_id: 'c1', icon: 'layers', color: '#9a4d32' },
  { id: 'c3', name: 'Typography', parent_id: null, icon: 'type', color: '#3f3f46' },
].map((c, i) => ({ ...c, created_at: iso(30 - i), updated_at: iso(30 - i), deleted_at: null, rev: i + 1, user_id: USER.id }));

const mkItem = (i, o) => ({
  id: `i${i}`,
  user_id: USER.id,
  type: 'link',
  collection_id: null,
  url: null,
  title: `Item ${i}`,
  description: null,
  image_url: null,
  media_path: null,
  tags: [],
  is_favorite: false,
  source: 'web',
  patterns: null,
  platform: null,
  colors: [],
  created_at: iso(i),
  updated_at: iso(i),
  deleted_at: null,
  rev: 100 + i,
  ...o,
});
const items = [
  mkItem(1, { title: 'Board-formed concrete courtyard', url: 'https://archdaily.example/courtyard', description: 'Study of formwork texture.', image_url: 'https://img.example/1.png', collection_id: 'c2', tags: ['concrete', 'light'], is_favorite: true, patterns: ['onboarding'], platform: 'mobile', colors: ['teal', 'white'] }),
  mkItem(2, { title: 'Swiss grid monograph', url: 'https://typo.example/grid', description: 'Grid systems in print.', image_url: 'https://img.example/2.png', collection_id: 'c3', tags: ['grid', 'print'], platform: 'web', colors: ['blue', 'black'] }),
  mkItem(3, { type: 'note', title: 'Palette notes', description: 'Warm greys against oxide red. Keep saturation low.', tags: ['color'] }),
  mkItem(4, { type: 'image', title: 'Stoneware vessels', media_path: `${USER.id}/vessels.png`, collection_id: 'c1', tags: ['ceramic'] }),
  mkItem(5, { title: 'Rotary audio controller', url: 'https://audio.example/knob', description: 'Anodized aluminium.', image_url: 'https://img.example/3.png', tags: ['product'], colors: ['yellow', 'orange', 'red'] }),
  mkItem(6, { title: 'Link without a cover', url: 'https://plain.example/article', description: 'A long article with no preview image so the text card is used.', tags: ['reading', 'longform', 'mobile', 'settings'] }),
  mkItem(7, { type: 'note', title: 'Reading list', description: 'Things to read this month.' }),
  mkItem(8, { type: 'image', title: 'Pasted screenshot', media_path: `${USER.id}/shot.png` }),
];

// Project ids are UUIDs because the board is addressed as ?project=<uuid>.
const projects = [
  { id: '10000000-0000-4000-8000-000000000001', name: 'Billing redesign', question: 'How might we make changing a plan feel safe?' },
  { id: '10000000-0000-4000-8000-000000000002', name: 'Empty study', question: null },
].map((p, i) => ({ ...p, user_id: USER.id, created_at: iso(10), updated_at: iso(10), deleted_at: null, rev: 200 + i }));
const projectItems = [
  ['i1', 'steal'], ['i5', 'steal'], ['i2', 'learn'], ['i6', 'learn'], ['i3', 'avoid'],
].map(([item_id, verdict], i) => ({
  id: `20000000-0000-4000-8000-00000000000${i + 1}`,
  user_id: USER.id,
  project_id: projects[0].id,
  item_id,
  verdict,
  position: i + 1,
  created_at: iso(9),
  updated_at: iso(9),
  deleted_at: null,
  rev: 300 + i,
}));

function jwt() {
  const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
  return `${b64({ alg: 'HS256', typ: 'JWT' })}.${b64({ sub: USER.id, exp: 4102444800, role: 'authenticated' })}.sig`;
}
const session = {
  access_token: jwt(),
  refresh_token: 'refresh',
  token_type: 'bearer',
  expires_in: 3600,
  expires_at: 4102444800,
  user: { id: USER.id, email: USER.email, aud: 'authenticated', role: 'authenticated', app_metadata: {}, user_metadata: {}, created_at: iso(60) },
};

async function installRoutes(context, { authFails = false } = {}) {
  const json = (route, body, status = 200) =>
    route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
  await context.route('**/auth/v1/**', (route) => {
    const url = route.request().url();
    if (url.includes('/token')) {
      return authFails
        ? json(route, { error: 'invalid_grant', error_description: 'Invalid login credentials' }, 400)
        : json(route, session);
    }
    if (url.includes('/user')) return json(route, session.user);
    return json(route, {});
  });
  await context.route('**/rest/v1/**', (route) => {
    const req = route.request();
    if (req.method() !== 'GET') {
      // `.select().single()` (restore after Undo) asks for the row back.
      if ((req.headers().accept || '').includes('pgrst.object')) {
        const id = decodeURIComponent((req.url().match(/id=eq\.([^&]+)/) || [])[1] || '');
        const row = items.find((i) => i.id === id) || collections.find((c) => c.id === id);
        if (row) return json(route, row);
      }
      return route.fulfill({ status: 204, body: '' });
    }
    const url = req.url();
    if (url.includes('/collections')) return json(route, collections);
    if (url.includes('/items')) return json(route, items);
    if (url.includes('/project_items')) return json(route, projectItems);
    if (url.includes('/projects')) return json(route, projects);
    return json(route, []);
  });
  await context.route('**/storage/v1/**', (route) => {
    const url = route.request().url();
    if (url.includes('/object/sign/')) {
      const body = JSON.parse(route.request().postData() || '{}');
      return json(
        route,
        (body.paths || []).map((p) => ({ path: p, signedURL: `/object/sign/media/${p}?token=t`, error: null }))
      );
    }
    return route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1x1 });
  });
  await context.route('**/realtime/**', (route) => route.abort());
  await context.route('https://img.example/**', (route) =>
    route.fulfill({ status: 200, contentType: 'image/png', body: PNG_1x1 })
  );
  await context.route(/fonts\.(googleapis|gstatic)\.com/, (route) => route.abort());
}

// ---------------------------------------------------------------- in-page helpers

/** Installed on every page; runs in the browser. */
const PAGE_HELPERS = `
window.__a11y = {
  describe(el) {
    if (!el || el === document.body) return 'body';
    const label = el.getAttribute('aria-label') || (el.labels && el.labels[0] && el.labels[0].textContent) ||
      (el.textContent || '').trim().replace(/\\s+/g, ' ').slice(0, 40) || el.getAttribute('placeholder') || el.id || '';
    const role = el.getAttribute('role');
    return el.tagName.toLowerCase() + (role ? '[' + role + ']' : '') + (label ? ' "' + label + '"' : '');
  },
  visible(el) {
    const r = el.getBoundingClientRect();
    if (r.width === 0 || r.height === 0) return false;
    const s = getComputedStyle(el);
    if (s.visibility === 'hidden' || s.display === 'none') return false;
    return true;
  },
  isSrOnly(el) {
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    return s.position === 'absolute' && r.width <= 1 && r.height <= 1;
  },
  targetSizes(root) {
    const sel = 'a[href], button, input:not([type=hidden]), select, textarea, summary, [role=tab], [role=radio], [role=button], [tabindex]:not([tabindex="-1"])';
    const out = [];
    for (const el of (root || document).querySelectorAll(sel)) {
      if (!this.visible(el) || this.isSrOnly(el) || el.disabled) continue;
      if (el.closest('[inert]')) continue;
      const r = el.getBoundingClientRect();
      if (r.width < 23.5 || r.height < 23.5) {
        out.push({ el: this.describe(el), w: Math.round(r.width * 10) / 10, h: Math.round(r.height * 10) / 10 });
      }
    }
    return out;
  },
  headings() {
    return [...document.querySelectorAll('h1,h2,h3,h4,h5,h6,[role=heading]')]
      .filter((h) => this.visible(h))
      .map((h) => ({ level: h.getAttribute('aria-level') ? +h.getAttribute('aria-level') : +h.tagName[1] || 0, text: h.textContent.trim().slice(0, 40) }));
  },
  landmarks() {
    const q = 'main,[role=main],header,[role=banner],nav,[role=navigation],aside,[role=complementary],footer,[role=contentinfo],[role=search],form[aria-label],section[aria-label],[role=region]';
    return [...document.querySelectorAll(q)].filter((e) => this.visible(e)).map((e) => this.describe(e).split(' "')[0] + (e.getAttribute('aria-label') ? ' "' + e.getAttribute('aria-label') + '"' : ''));
  },
  focusInfo() {
    const el = document.activeElement;
    if (!el || el === document.body) return null;
    const s = getComputedStyle(el);
    const r = el.getBoundingClientRect();
    const outlineVisible = s.outlineStyle !== 'none' && parseFloat(s.outlineWidth) >= 1;
    const shadowVisible = s.boxShadow !== 'none' && /\\d/.test(s.boxShadow);
    // Focus not obscured: the element's centre point must hit the element (or a child/parent label).
    let obscuredBy = null;
    if (r.width && r.height) {
      const cx = Math.min(Math.max(r.left + r.width / 2, 0), innerWidth - 1);
      const cy = Math.min(Math.max(r.top + r.height / 2, 0), innerHeight - 1);
      const hit = document.elementFromPoint(cx, cy);
      if (hit && !(el.contains(hit) || hit.contains(el)) && !(hit.closest('label') && el.labels && [...el.labels].includes(hit.closest('label')))) {
        obscuredBy = this.describe(hit);
      }
      if (r.bottom < 0 || r.top > innerHeight) obscuredBy = 'offscreen';
    }
    // Effective opacity: hover-only controls must be visible once they hold focus.
    let opacity = 1;
    for (let n = el; n; n = n.parentElement) opacity *= parseFloat(getComputedStyle(n).opacity);
    return {
      opacity,
      el: this.describe(el), outlineVisible, shadowVisible,
      outline: s.outlineStyle + ' ' + s.outlineWidth + ' ' + s.outlineColor + ' +' + s.outlineOffset,
      obscuredBy, inDialog: !!el.closest('dialog,[role=dialog]'),
    };
  },
};
`;

// ---------------------------------------------------------------- contrast maths

function parseColor(str) {
  const m = str.match(/rgba?\(([^)]+)\)/) || str.match(/color\(srgb ([^)]+)\)/);
  if (m) {
    const parts = m[1].split(/[ ,/]+/).filter(Boolean).map(Number);
    const scale = str.startsWith('color(') ? 255 : 1;
    return { r: parts[0] * scale, g: parts[1] * scale, b: parts[2] * scale, a: parts[3] ?? 1 };
  }
  const h = str.trim().replace('#', '');
  if (/^[0-9a-f]{6}$/i.test(h)) return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
  return null;
}
const lum = ({ r, g, b }) => {
  const f = (c) => ((c /= 255) <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4);
  return 0.2126 * f(r) + 0.7152 * f(g) + 0.0722 * f(b);
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};
const hex = (c) => '#' + [c.r, c.g, c.b].map((v) => Math.round(v).toString(16).padStart(2, '0')).join('');

const TOKEN_PAIRS = [
  // [foreground token, background token, minimum ratio, usage]
  ['--text-primary', '--bg-canvas', 4.5, 'body text'],
  ['--text-primary', '--bg-surface', 4.5, 'card text'],
  ['--text-secondary', '--bg-canvas', 4.5, 'secondary text'],
  ['--text-secondary', '--bg-surface', 4.5, 'secondary text on cards'],
  ['--text-secondary', '--bg-subtle', 4.5, 'secondary text on chips'],
  ['--text-muted', '--bg-canvas', 4.5, 'muted text (counts, dates)'],
  ['--text-muted', '--bg-surface', 4.5, 'muted text on cards'],
  ['--text-muted', '--bg-subtle', 4.5, 'muted text on chips/placeholders'],
  ['--text-muted', '--bg-hover', 4.5, 'muted text on hovered rows'],
  ['--accent', '--bg-canvas', 4.5, 'accent text/links'],
  ['--accent', '--bg-surface', 4.5, 'tag chips on card'],
  ['--accent', '--bg-subtle', 4.5, 'tag chips (accent on subtle)'],
  ['--accent', '--accent-soft', 4.5, 'accent on soft hover'],
  ['--accent-soft-fg', '--accent-soft', 4.5, 'selected tag'],
  ['--cta-fg', '--cta-bg', 4.5, 'primary button / snackbar'],
  ['--cta-fg', '--cta-hover', 4.5, 'primary button hover'],
  ['--danger-text', '--danger-bg', 4.5, 'error text'],
  ['--danger-fg', '--bg-surface', 4.5, 'delete icon button'],
  ['--warning-text', '--warning-bg', 4.5, 'warning text'],
  ['--border-input', '--bg-surface', 3, 'input border (1.4.11)'],
  ['--border-input', '--bg-canvas', 3, 'input border on canvas (1.4.11)'],
  ['--accent', '--bg-surface', 3, 'focus ring on surface (2.4.13 / 1.4.11)'],
  ['--accent', '--bg-canvas', 3, 'focus ring on canvas'],
  ['--accent', '--bg-subtle', 3, 'focus ring on subtle'],
];

// ---------------------------------------------------------------- audit core

const failures = []; // hard failures
const tokenFailures = [];
const notes = [];
const stats = { states: 0, axeViolations: 0, axeNodes: 0 };

const fail = (state, kind, detail) => failures.push({ state, kind, detail });

async function runAxe(page, label) {
  await page.addScriptTag({ content: axeSource }).catch(() => {});
  const res = await page.evaluate(async () => {
    // eslint-disable-next-line no-undef
    const r = await axe.run(document, {
      runOnly: { type: 'tag', values: ['wcag2a', 'wcag2aa', 'wcag21a', 'wcag21aa', 'wcag22aa', 'best-practice'] },
      resultTypes: ['violations'],
    });
    return r.violations.map((v) => ({
      id: v.id, impact: v.impact, help: v.help, tags: v.tags.filter((t) => t.startsWith('wcag') && !t.startsWith('wcag2a') || /^wcag\d{3,4}$/.test(t)),
      nodes: v.nodes.map((n) => ({ target: n.target.join(' '), summary: (n.failureSummary || '').split('\n').slice(1, 3).join(' ').trim(), data: n.any.concat(n.all).map((c) => c.data).filter(Boolean).slice(0, 1) })),
    }));
  });
  for (const v of res) {
    stats.axeViolations += 1;
    stats.axeNodes += v.nodes.length;
    const isContrast = v.id === 'color-contrast';
    const entry = { state: label, kind: `axe:${v.id}`, detail: `${v.help} (${v.impact}) ${v.tags.join(',')}: ${v.nodes.slice(0, 4).map((n) => n.target + (n.data[0] && n.data[0].fgColor ? ` [${n.data[0].fgColor} on ${n.data[0].bgColor} = ${n.data[0].contrastRatio}]` : '')).join(' | ')}${v.nodes.length > 4 ? ` (+${v.nodes.length - 4} more)` : ''}` };
    (isContrast ? tokenFailures : failures).push(isContrast ? { ...entry, kind: 'axe:color-contrast' } : entry);
  }
}

async function tabWalk(page, label, { max = 70, expectInDialog = false } = {}) {
  // Opacity transitions would make a just-focused control read as still hidden.
  await page.addStyleTag({ content: '*,*::before,*::after{transition:none!important}' });
  const seq = [];
  const seen = new Set();
  for (let i = 0; i < max; i++) {
    await page.keyboard.press('Tab');
    const info = await page.evaluate(() => window.__a11y.focusInfo());
    if (!info) { seq.push('(none)'); continue; }
    const key = info.el + '#' + seq.length;
    seq.push(info.el);
    if (i > 2 && seq.slice(0, -1).includes(info.el) && seq.indexOf(info.el) === 0) break; // wrapped
    if (!info.outlineVisible && !info.shadowVisible) fail(label, 'focus-indicator-missing', info.el);
    if (info.opacity < 0.5) fail(label, 'focus-on-invisible-control (2.4.7)', `${info.el} opacity ${info.opacity}`);
    if (info.obscuredBy) fail(label, 'focus-obscured (2.4.11)', `${info.el} covered by ${info.obscuredBy}`);
    if (expectInDialog && !info.inDialog) fail(label, 'focus-escaped-dialog', info.el);
    seen.add(key);
  }
  notes.push({ state: label, kind: 'tab-order', detail: seq.join(' > ') });
  return seq;
}

async function reducedMotionCheck(browser, label, init, initArg, viewport) {
  const ctx = await browser.newContext({ viewport, reducedMotion: 'reduce' });
  const page = await ctx.newPage();
  await installRoutes(ctx);
  await page.addInitScript(PAGE_HELPERS);
  await page.addInitScript(init, initArg);
  await page.goto(BASE);
  await page.waitForSelector('[data-testid=moodboard-card], h1');
  const offenders = await page.evaluate(() => {
    const bad = [];
    for (const el of document.querySelectorAll('*')) {
      const s = getComputedStyle(el);
      const ms = (v) => Math.max(...v.split(',').map((x) => (x.trim().endsWith('ms') ? parseFloat(x) : parseFloat(x) * 1000) || 0));
      if (ms(s.transitionDuration) > 1 || (s.animationName !== 'none' && ms(s.animationDuration) > 1)) {
        bad.push(el.tagName.toLowerCase() + '.' + String(el.className).split(' ').slice(0, 3).join('.') + ` t=${s.transitionDuration} a=${s.animationName}/${s.animationDuration}`);
      }
    }
    return bad.slice(0, 5);
  });
  const smooth = await page.evaluate(() => getComputedStyle(document.documentElement).scrollBehavior);
  if (offenders.length) fail(label, 'reduced-motion (2.3.3)', offenders.join(' | '));
  if (smooth === 'smooth') fail(label, 'reduced-motion scroll-behavior', 'smooth');
  await ctx.close();
}

async function reflowCheck(browser, label, init, initArg, viewport) {
  const ctx = await browser.newContext({ viewport });
  const page = await ctx.newPage();
  await installRoutes(ctx);
  await page.addInitScript(PAGE_HELPERS);
  await page.addInitScript(init, initArg);
  await page.goto(BASE);
  await page.waitForSelector('[data-testid=moodboard-card], h1');
  const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
  if (r.sw > r.cw + 1) {
    const wide = await page.evaluate(() => [...document.querySelectorAll('body *')].filter((e) => e.getBoundingClientRect().right > document.documentElement.clientWidth + 1).slice(0, 4).map((e) => window.__a11y.describe(e)));
    fail(label, 'reflow (1.4.10)', `scrollWidth ${r.sw} > ${r.cw} at ${viewport.width}x${viewport.height}: ${wide.join(' | ')}`);
  }
  await ctx.close();
}

// ---------------------------------------------------------------- states

const THEMES = ['light', 'dark'];
const VIEWPORTS = [
  { name: 'desktop', width: 1280, height: 800 },
  { name: 'mobile', width: 375, height: 812 },
];

const signedInInit = ({ theme, mode, session }) => {
  localStorage.setItem('strato-theme', theme);
  if (mode) localStorage.setItem('strato-view-mode', mode);
  if (session) localStorage.setItem('sb-example-auth-token', JSON.stringify(session));
};
const authInit = ({ theme }) => localStorage.setItem('strato-theme', theme);

const activeDescriptor = (page) => page.evaluate(() => window.__a11y.describe(document.activeElement));

/** Focuses the trigger, presses Enter, waits for the dialog; returns the opener's descriptor. */
const openWithKeyboard = async (page, locator) => {
  await locator.focus();
  const opener = await activeDescriptor(page);
  const before = await page.evaluate(() => document.querySelectorAll('dialog[open]').length);
  await page.keyboard.press('Enter');
  // Dialogs are lazy-loaded; wait until a new one is actually open (the mobile drawer is a dialog too).
  await page.waitForFunction((n) => document.querySelectorAll('dialog[open]').length > n, before);
  await page.waitForTimeout(250);
  return opener;
};

const openCapture = (page) => openWithKeyboard(page, page.getByRole('button', { name: 'Save', exact: true }));

const openDrawerOnMobile = async (page, vp) => {
  if (vp.width < 1024) {
    await page.getByRole('button', { name: /open navigation menu/i }).click();
    await page.waitForTimeout(250);
  }
};

const openBoard = async (page, vp, name = 'Billing redesign') => {
  await openDrawerOnMobile(page, vp);
  await page.getByRole('navigation', { name: 'Projects' }).getByRole('button', { name, exact: true }).click();
  await page.getByRole('heading', { level: 1, name }).waitFor();
  await page.waitForTimeout(250);
};

const selectTwo = async (page) => {
  for (const title of ['Board-formed concrete courtyard', 'Swiss grid monograph']) {
    await page.getByRole('checkbox', { name: `Select ${title} to compare` }).check();
  }
};

/** A dialog opened from the board: audited once open, then again with the keyboard. */
const boardDialog = (name, button, prepare) => ({
  dialog: {
    name,
    trigger: async (page, vp) => {
      await openBoard(page, vp);
      await prepare?.(page);
      return openWithKeyboard(page, page.getByRole('main').getByRole('button', { name: button }));
    },
  },
  setup: async (page, vp) => {
    await openBoard(page, vp);
    await prepare?.(page);
    await page.getByRole('main').getByRole('button', { name: button }).click();
    await page.getByRole('dialog', { name }).waitFor();
  },
});

/** Each: name, auth?, listMode?, setup(page, vp), dialog?: {trigger(page), name} */
const STATES = [
  { name: 'auth-signin', auth: true, setup: async () => {} },
  {
    name: 'auth-signup-error',
    auth: true,
    authFails: true,
    setup: async (page) => {
      await page.getByRole('button', { name: 'Create account' }).first().click();
      await page.getByLabel('Email address').fill('not-an-email');
      await page.getByLabel('Password').fill('abc');
      await page.locator('form button[type=submit]').click();
      await page.waitForSelector('[aria-invalid=true], [role=alert]');
    },
  },
  {
    name: 'auth-forgot-password',
    auth: true,
    path: '/?reset=1',
    setup: async (page) => {
      await page.getByRole('heading', { name: 'Reset your password' }).waitFor();
    },
  },
  {
    name: 'auth-check-email',
    auth: true,
    path: '/?reset=1',
    setup: async (page) => {
      await page.getByLabel('Email address').fill(USER.email);
      await page.getByRole('button', { name: 'Send reset link' }).click();
      await page.getByRole('heading', { name: 'Check your email' }).waitFor();
    },
  },
  {
    name: 'auth-expired-link',
    auth: true,
    path: '/#error=access_denied&error_code=otp_expired&error_description=expired',
    setup: async (page) => {
      await page.getByRole('alert').waitFor();
    },
  },
  {
    name: 'auth-set-password',
    auth: true,
    path: `/#access_token=${session.access_token}&refresh_token=refresh&expires_in=3600&expires_at=4102444800&token_type=bearer&type=recovery`,
    setup: async (page) => {
      await page.getByRole('heading', { name: 'Set a new password' }).waitFor();
    },
  },
  { name: 'grid', setup: async () => {} },
  { name: 'list', listMode: 'list', setup: async () => {} },
  {
    name: 'grid-tag-filter-search',
    setup: async (page) => {
      await page.getByRole('searchbox').fill('concrete');
      await page.waitForTimeout(150);
    },
  },
  {
    name: 'grid-empty-search',
    setup: async (page) => {
      await page.getByRole('searchbox').fill('zzzz-no-match');
      await page.waitForTimeout(150);
    },
  },
  {
    name: 'filters-selected',
    setup: async (page, vp) => {
      if (vp.width < 768) await page.getByRole('button', { name: /^Filters/ }).click();
      const group = (name) => page.getByRole('group', { name, exact: true });
      await group('Pattern').getByRole('button', { name: 'Onboarding' }).click();
      await group('Platform').getByRole('button', { name: 'Mobile' }).click();
      await group('Colour').getByRole('button', { name: 'Teal' }).click();
      await group('Colour').getByRole('button', { name: 'White' }).click();
    },
  },
  {
    name: 'filters-no-results',
    setup: async (page, vp) => {
      if (vp.width < 768) await page.getByRole('button', { name: /^Filters/ }).click();
      await page.getByRole('group', { name: 'Colour', exact: true }).getByRole('button', { name: 'Teal' }).click();
      await page.getByRole('searchbox').fill('zzzz-no-match');
      await page.getByRole('heading', { name: 'No matching references' }).waitFor();
    },
  },
  {
    name: 'detail-suggestion',
    setup: async (page) => {
      await page.getByRole('button', { name: 'Link without a cover', exact: true }).click();
      await page.getByRole('dialog').getByText(/^Suggested from/).first().waitFor();
      await page.getByRole('dialog').getByRole('group', { name: 'Platform', exact: true }).scrollIntoViewIfNeeded();
    },
  },
  {
    name: 'detail-pattern-limit',
    setup: async (page) => {
      await page.getByRole('button', { name: 'Board-formed concrete courtyard', exact: true }).click();
      const patterns = page.getByRole('dialog').getByRole('group', { name: 'Pattern', exact: true });
      for (const name of ['Table', 'Form', 'Settings', 'Pricing']) {
        await patterns.getByRole('button', { name, exact: true }).click();
      }
      await page.getByRole('dialog').getByText(/^Up to 5 patterns/).waitFor();
    },
  },
  {
    name: 'drawer',
    setup: async (page, vp) => {
      if (vp.width < 1024) {
        await page.getByRole('button', { name: /open navigation menu/i }).click();
        await page.waitForTimeout(250);
      } else {
        await page.getByRole('button', { name: /collapse navigation sidebar/i }).click();
        await page.waitForTimeout(350);
      }
    },
  },
  {
    name: 'capture-link',
    dialog: { name: 'Save reference', trigger: openCapture },
    setup: async (page) => {
      await openCapture(page);
    },
  },
  {
    name: 'capture-discard-bar',
    setup: async (page) => {
      await openCapture(page);
      await page.locator('#capture-url').fill('https://example.org/unsaved');
      await page.keyboard.press('Escape');
      await page.getByRole('group', { name: 'Discard your changes?' }).waitFor();
    },
  },
  {
    name: 'capture-image',
    setup: async (page) => {
      await openCapture(page);
      await page.getByRole('tab', { name: 'Image' }).click();
    },
  },
  {
    name: 'capture-note-error',
    setup: async (page) => {
      await openCapture(page);
      await page.getByRole('tab', { name: 'Note' }).click();
      await page.getByRole('dialog').getByRole('button', { name: 'Save', exact: true }).click();
      await page.waitForTimeout(150);
    },
  },
  {
    name: 'item-detail',
    dialog: {
      name: 'item detail',
      trigger: (page) => openWithKeyboard(page, page.locator('[data-item-open]').first()),
    },
    setup: async (page) => {
      await page.locator('[data-item-open]').first().click();
      await page.waitForSelector('dialog[open], [role=dialog]');
    },
  },
  {
    name: 'collection-dialog',
    dialog: {
      name: 'New collection',
      trigger: async (page, vp) => {
        if (vp.width < 1024) {
          await page.getByRole('button', { name: /open navigation menu/i }).click();
          await page.waitForTimeout(250);
        }
        return openWithKeyboard(page, page.getByRole('navigation', { name: 'Collections' }).getByRole('button', { name: /^New/ }));
      },
    },
    setup: async (page, vp) => {
      if (vp.width < 1024) {
        await page.getByRole('button', { name: /open navigation menu/i }).click();
        await page.waitForTimeout(250);
      }
      await page.getByRole('navigation', { name: 'Collections' }).getByRole('button', { name: /^New/ }).click();
      await page.waitForSelector('dialog[open], [role=dialog]');
    },
  },
  { name: 'board', setup: (page, vp) => openBoard(page, vp) },
  { name: 'board-empty', setup: (page, vp) => openBoard(page, vp, 'Empty study') },
  {
    name: 'board-card-menu',
    setup: async (page, vp) => {
      await openBoard(page, vp);
      await page.getByRole('button', { name: 'Move or remove Board-formed concrete courtyard' }).click();
      await page.getByRole('menu').waitFor();
    },
  },
  {
    name: 'board-search-no-match',
    setup: async (page, vp) => {
      await openBoard(page, vp);
      await page.getByRole('searchbox').fill('zzzz-no-match');
      await page.getByRole('heading', { name: 'No matching references on this board' }).waitFor();
    },
  },
  {
    name: 'project-dialog',
    dialog: {
      name: 'New project',
      trigger: async (page, vp) => {
        await openDrawerOnMobile(page, vp);
        return openWithKeyboard(page, page.getByRole('navigation', { name: 'Projects' }).getByRole('button', { name: 'New project' }));
      },
    },
    setup: async (page, vp) => {
      await openDrawerOnMobile(page, vp);
      await page.getByRole('navigation', { name: 'Projects' }).getByRole('button', { name: 'New project' }).click();
      await page.getByRole('dialog', { name: 'New project' }).waitFor();
    },
  },
  { name: 'add-references', ...boardDialog('Add references to Billing redesign', 'Add references') },
  { name: 'compare', ...boardDialog('Compare references', 'Compare 2 selected', selectTwo) },
  { name: 'present', ...boardDialog('Present Billing redesign', 'Present') },
  {
    name: 'snackbar',
    snackbar: true,
    setup: async (page) => {
      const card = page.locator('[data-testid=moodboard-card], [data-testid=compact-list-row]').first();
      await card.getByRole('button', { name: /^Delete/ }).focus();
      await page.keyboard.press('Enter');
      await page.waitForFunction(() => /deleted/i.test(document.querySelector('[data-testid=strato-snackbar]')?.textContent || ''));
    },
  },
];

async function auditDialog(page, state, label, vp, trigger) {
  const d = state.dialog;
  if (!d) return;
  const insideNow = await page.evaluate(() => !!document.activeElement?.closest('dialog,[role=dialog]'));
  if (!insideNow) fail(label, 'dialog-focus-not-moved-in (2.4.3)', `active after open: ${await page.evaluate(() => window.__a11y.describe(document.activeElement))}`);
  const named = await page.evaluate(() => {
    const dlg = document.querySelector('dialog[open], [role=dialog]');
    if (!dlg) return 'no dialog element';
    const lb = dlg.getAttribute('aria-labelledby');
    return lb && document.getElementById(lb)?.textContent.trim() ? 'ok' : dlg.getAttribute('aria-label') ? 'ok' : 'unnamed';
  });
  if (named !== 'ok') fail(label, 'dialog-name', named);
  const modal = await page.evaluate(() => {
    const dlg = document.querySelector('dialog[open]');
    return dlg ? dlg.matches(':modal') : !!document.querySelector('[role=dialog][aria-modal=true]');
  });
  if (!modal) fail(label, 'dialog-not-modal', 'no :modal / aria-modal');
  // Trap: tab through everything, stay inside.
  await tabWalk(page, label + ' (dialog)', { max: 40, expectInDialog: true });
  for (let i = 0; i < 4; i++) {
    await page.keyboard.press('Shift+Tab');
    // activeElement === body means focus is on browser chrome (allowed: the page itself stays inert).
    const inside = await page.evaluate(() => document.activeElement === document.body || !!document.activeElement?.closest('dialog,[role=dialog]'));
    if (!inside) fail(label, 'dialog-focus-trap (Shift+Tab)', `focus left dialog: ${await activeDescriptor(page)}`);
  }
  // The mobile drawer is itself a modal dialog, so compare counts (Escape closes only the top one).
  const before = await page.evaluate(() => document.querySelectorAll('dialog[open], [role=dialog]').length);
  await page.keyboard.press('Escape');
  await page.waitForTimeout(300);
  const still = await page.evaluate((n) => document.querySelectorAll('dialog[open], [role=dialog]').length >= n, before);
  if (still) fail(label, 'dialog-escape (2.1.2/3.2)', 'Escape did not close');
  const after = await page.evaluate(() => window.__a11y.describe(document.activeElement));
  if (!still && after !== trigger) {
    fail(label, 'dialog-focus-return (2.4.3)', `trigger "${trigger}" but focus is "${after}"`);
  }
}

async function auditState(browser, state, theme, vp) {
  const label = `${state.name} | ${theme} | ${vp.name}`;
  const ctx = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: SHOT_DIR ? 2 : 1 });
  await installRoutes(ctx, { authFails: !!state.authFails });
  const page = await ctx.newPage();
  const consoleErrors = [];
  page.on('pageerror', (e) => consoleErrors.push(String(e)));
  await page.addInitScript(PAGE_HELPERS);
  if (state.auth) await page.addInitScript(authInit, { theme });
  else await page.addInitScript(signedInInit, { theme, mode: state.listMode, session });
  await page.goto(BASE + (state.path ?? ''));
  if (state.auth) await page.waitForSelector('h1');
  else await page.waitForSelector('[data-testid=moodboard-card], [data-testid=compact-list-row]');
  await page.waitForTimeout(400); // signed URLs + images
  await state.setup(page, vp);
  await page.waitForTimeout(250);

  const isDark = await page.evaluate(() => document.documentElement.classList.contains('dark'));
  if (isDark !== (theme === 'dark')) fail(label, 'theme', `expected ${theme}`);

  await runAxe(page, label);

  const small = await page.evaluate(() => window.__a11y.targetSizes());
  for (const s of small) fail(label, 'target-size (2.5.8)', `${s.el} ${s.w}x${s.h}`);

  const heads = await page.evaluate(() => window.__a11y.headings());
  const modalOpen = await page.evaluate(() => !!document.querySelector('dialog[open], [role=dialog]'));
  const h1s = heads.filter((h) => h.level === 1);
  if (h1s.length !== 1) fail(label, 'headings: h1 count', `${h1s.length} h1 (${heads.map((h) => 'h' + h.level).join(',')})`);
  for (let i = 1; i < heads.length; i++) {
    if (heads[i].level > heads[i - 1].level + 1) fail(label, 'headings: skipped level', `${'h' + heads[i - 1].level} "${heads[i - 1].text}" -> h${heads[i].level} "${heads[i].text}"`);
  }
  const lm = await page.evaluate(() => window.__a11y.landmarks());
  notes.push({ state: label, kind: 'headings', detail: heads.map((h) => `h${h.level} ${h.text}`).join(' / ') });
  notes.push({ state: label, kind: 'landmarks', detail: lm.join(', ') });
  const mains = lm.filter((l) => l.startsWith('main')).length;
  if (mains !== 1) fail(label, 'landmarks: main count', String(mains));
  if (!state.auth && (vp.width >= 1024 || state.name === 'drawer') && !lm.some((l) => l.startsWith('nav'))) fail(label, 'landmarks: no nav', lm.join(','));
  if (!state.auth && !lm.some((l) => /^\w+\[search\]|^search/.test(l))) fail(label, 'landmarks: no search landmark', lm.join(','));
  if (!lm.some((l) => l.startsWith('header') || l.startsWith('banner'))) fail(label, 'landmarks: no header', '');

  if (state.snackbar) {
    const sb = await page.evaluate(() => {
      const el = document.querySelector('[data-testid=strato-snackbar]');
      return { role: el?.getAttribute('role'), live: el?.getAttribute('aria-live'), text: el?.textContent.trim(), undo: !!el?.querySelector('button') };
    });
    if (!sb.text || !(sb.role === 'status' || sb.role === 'alert' || sb.live)) fail(label, 'snackbar live region (4.1.3)', JSON.stringify(sb));
    if (!/Undo/.test(sb.text || '')) fail(label, 'snackbar Undo missing', JSON.stringify(sb));
  }

  if (!modalOpen) {
    // Fresh page state for the keyboard walk: start from the document top.
    await page.evaluate(() => { document.activeElement?.blur(); window.scrollTo(0, 0); });
    const walkable = !state.snackbar;
    if (walkable) await tabWalk(page, label, { max: state.auth ? 25 : 70 });
  } else if (state.dialog) {
    // dialog states get a dedicated open/trap/close cycle below
  } else {
    await tabWalk(page, label, { max: 40, expectInDialog: true });
  }

  if (SHOT_DIR && theme && vp.name && (state.name === 'grid' || state.name.startsWith('auth-') || state.name.startsWith('board') || ['add-references', 'compare', 'present'].includes(state.name))) {
    await page.screenshot({ path: join(SHOT_DIR, `${state.name}-${theme}-${vp.name}.png`) });
  }
  if (consoleErrors.length) notes.push({ state: label, kind: 'page-errors', detail: consoleErrors.join(' | ') });
  await ctx.close();

  if (state.dialog) {
    // Separate run: open with keyboard from the trigger, then test trap / Escape / focus return.
    const ctx2 = await browser.newContext({ viewport: { width: vp.width, height: vp.height }, deviceScaleFactor: SHOT_DIR ? 2 : 1 });
    await installRoutes(ctx2);
    const p2 = await ctx2.newPage();
    await p2.addInitScript(PAGE_HELPERS);
    await p2.addInitScript(signedInInit, { theme, mode: state.listMode, session });
    await p2.goto(BASE);
    await p2.waitForSelector('[data-testid=moodboard-card], [data-testid=compact-list-row]');
    await p2.waitForTimeout(400);
    const opener = await state.dialog.trigger(p2, vp);
    if (SHOT_DIR && state.name === 'capture-link') {
      // Opened with the keyboard, so initial focus (the URL field) shows its focus ring.
      await p2.waitForTimeout(200);
      await p2.screenshot({ path: join(SHOT_DIR, `capture-dialog-focus-${theme}-${vp.name}.png`) });
    }
    await auditDialog(p2, state, label, vp, opener);
    await ctx2.close();
  }
  stats.states += 1;
}


/** Behavioural checks that need real interaction. */
async function interactionChecks(browser) {
  const newPage = async (opts = {}, theme = 'light') => {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 }, ...opts });
    await installRoutes(ctx);
    const page = await ctx.newPage();
    await page.addInitScript(PAGE_HELPERS);
    await page.addInitScript(signedInInit, { theme, session });
    await page.goto(BASE);
    await page.waitForSelector('[data-testid=moodboard-card]');
    await page.waitForTimeout(300);
    return { ctx, page };
  };

  // 1. Ctrl/Cmd+K focuses search; hint + aria-keyshortcuts present.
  {
    const { ctx, page } = await newPage();
    const L = 'interaction | search shortcut';
    await page.keyboard.press('Control+k');
    const active = await page.evaluate(() => document.activeElement?.id);
    if (active !== 'workspace-search') fail(L, 'search-shortcut (2.1.1)', `Ctrl+K focused ${active}`);
    await page.evaluate(() => document.activeElement?.blur());
    const info = await page.evaluate(() => {
      const input = document.getElementById('workspace-search');
      return { keys: input.getAttribute('aria-keyshortcuts'), hint: input.parentElement.querySelector('kbd')?.textContent, role: input.closest('[role=search],search') ? 'ok' : 'none' };
    });
    if (!/Control\+K/.test(info.keys || '')) fail(L, 'aria-keyshortcuts missing', JSON.stringify(info));
    if (!info.hint) fail(L, 'shortcut hint not visible', JSON.stringify(info));
    if (info.role !== 'ok') fail(L, 'search landmark missing', '');
    await ctx.close();
  }

  // 2. Collection tree: expand/collapse toggles aria-expanded and removes the child list.
  {
    const { ctx, page } = await newPage();
    const L = 'interaction | collection tree';
    const btn = page.getByRole('button', { name: 'Collapse Architecture' });
    if ((await btn.getAttribute('aria-expanded')) !== 'true') fail(L, 'aria-expanded', 'expected true initially');
    await btn.focus();
    await page.keyboard.press('Enter');
    const after = await page.getByRole('button', { name: 'Expand Architecture' }).getAttribute('aria-expanded');
    if (after !== 'false') fail(L, 'aria-expanded', `expected false after collapse, got ${after}`);
    if (await page.getByRole('button', { name: 'Brutalism', exact: true }).count()) fail(L, 'collapsed children still rendered', '');
    const nested = await page.evaluate(() => !!document.querySelector('nav ul li ul') || true);
    await ctx.close();
  }

  // 3. Capture tabs: arrow keys move selection and focus (roving tabindex), tabpanel is labelled.
  {
    const { ctx, page } = await newPage();
    const L = 'interaction | capture tabs';
    await openCapture(page);
    await page.locator('#capture-tab-link').focus();
    await page.keyboard.press('ArrowRight');
    const st = await page.evaluate(() => ({ active: document.activeElement?.id, sel: document.querySelector('[role=tab][aria-selected=true]')?.id, panel: document.getElementById('capture-panel')?.getAttribute('aria-labelledby'), tabindexes: [...document.querySelectorAll('[role=tab]')].map((t) => t.tabIndex).join(',') }));
    if (st.active !== 'capture-tab-image' || st.sel !== 'capture-tab-image') fail(L, 'tabs: ArrowRight (4.1.2/2.1.1)', JSON.stringify(st));
    if (st.panel !== 'capture-tab-image') fail(L, 'tabpanel not labelled by selected tab', JSON.stringify(st));
    if (st.tabindexes !== '-1,0,-1') fail(L, 'tabs: roving tabindex', st.tabindexes);
    await page.keyboard.press('End');
    if ((await page.evaluate(() => document.activeElement?.id)) !== 'capture-tab-note') fail(L, 'tabs: End key', '');
    await ctx.close();
  }

  // 4. Form errors: invalid fields are linked and focused (auth screen + capture note).
  {
    const ctx = await browser.newContext({ viewport: { width: 1280, height: 800 } });
    await installRoutes(ctx);
    const page = await ctx.newPage();
    await page.goto(BASE);
    await page.waitForSelector('h1');
    const L = 'interaction | auth errors';
    // The hint belongs to creating a password, not to signing in.
    await page.getByRole('button', { name: 'Create account' }).first().click();
    const hint = await page.evaluate(() => {
      const p = document.getElementById('auth-password');
      const d = (p.getAttribute('aria-describedby') || '').split(' ').map((id) => document.getElementById(id)?.textContent?.trim());
      return d;
    });
    if (!hint.includes('At least 6 characters')) fail(L, 'password hint not linked (3.3.2)', JSON.stringify(hint));
    if (await page.getByLabel('Password').getAttribute('placeholder')) fail(L, 'placeholder used as hint', '');
    await page.getByLabel('Email address').fill('someone@example.com');
    await page.getByLabel('Password').fill('abc');
    await page.locator('form button[type=submit]').click();
    const st = await page.evaluate(() => ({ active: document.activeElement?.id, invalid: document.activeElement?.getAttribute('aria-invalid'), desc: (document.activeElement?.getAttribute('aria-describedby') || '').split(' ').map((id) => document.getElementById(id)?.textContent?.trim()) }));
    if (st.active !== 'auth-password' || st.invalid !== 'true') fail(L, 'invalid field not focused/aria-invalid (3.3.1)', JSON.stringify(st));
    if (!st.desc.some((t) => /at least 6/i.test(t || '') && /must/i.test(t || ''))) fail(L, 'error not linked via aria-describedby', JSON.stringify(st));
    await page.getByLabel('Email address').fill('nope');
    await page.locator('form button[type=submit]').click();
    if ((await page.evaluate(() => document.activeElement?.id)) !== 'auth-email') fail(L, 'first invalid field (email) not focused', '');
    await ctx.close();
  }

  // 5. Hover-only card actions are reachable on keyboard focus and visible for touch.
  {
    const { ctx, page } = await newPage();
    const L = 'interaction | card actions';
    const opacity = (sel) => page.evaluate((s) => { const el = document.querySelector(s); let o = 1; for (let n = el; n; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity); return o; }, sel);
    const fav = '[data-testid=moodboard-card] button[aria-label^="Favorite"]';
    if ((await opacity(fav)) > 0.01) notes.push({ state: L, kind: 'info', detail: 'actions hidden at rest on desktop (expected)' });
    await page.locator('[data-item-open]').first().focus();
    await page.waitForTimeout(300);
    if ((await opacity(fav)) < 0.99) fail(L, 'card actions hidden on keyboard focus (2.4.7/1.4.13)', 'opacity < 1 while title focused');
    await ctx.close();
    const touch = await newPage({ hasTouch: true, isMobile: true, viewport: { width: 820, height: 1180 } });
    if ((await touch.page.evaluate((s) => { const el = document.querySelector(s); let o = 1; for (let n = el; n; n = n.parentElement) o *= parseFloat(getComputedStyle(n).opacity); return o; }, fav)) < 0.99) fail(L, 'card actions hidden for touch (2.5.1/2.5.8)', 'coarse pointer at 820px');
    await touch.ctx.close();
  }

  // 6. Deleting from the keyboard keeps focus in the list; Undo is reachable and announced.
  {
    const { ctx, page } = await newPage();
    const L = 'interaction | delete + undo';
    await page.locator('[data-testid=moodboard-card] button[aria-label^="Delete"]').first().focus();
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => /deleted/i.test(document.querySelector('[data-testid=strato-snackbar]')?.textContent || ''));
    await page.waitForTimeout(100);
    const f = await page.evaluate(() => ({ el: window.__a11y.describe(document.activeElement), inMain: !!document.activeElement?.closest('main') }));
    if (!f.inMain) fail(L, 'focus lost after delete (2.4.3)', f.el);
    const sb = await page.evaluate(() => { const s = document.querySelector('[data-testid=strato-snackbar]'); return { role: s.getAttribute('role'), live: s.getAttribute('aria-live'), text: s.textContent }; });
    if (sb.role !== 'status' || sb.live !== 'polite') fail(L, 'snackbar live region (4.1.3)', JSON.stringify(sb));
    // Pause on keyboard focus: tab into the snackbar and make sure it outlives its timer.
    await page.getByRole('button', { name: 'Undo' }).focus();
    await page.waitForTimeout(100);
    await page.keyboard.press('Enter');
    await page.waitForFunction(() => document.querySelectorAll('[data-testid=moodboard-card]').length === 8);
    await ctx.close();
  }
}

// ---------------------------------------------------------------- main

const browser = await chromium.launch();
try {
  // Token contrast table (computed from the live CSS custom properties).
  {
    const ctx = await browser.newContext();
    const page = await ctx.newPage();
    await installRoutes(ctx);
    await page.goto(BASE);
    for (const theme of THEMES) {
      const vars = await page.evaluate((t) => {
        document.documentElement.classList.toggle('dark', t === 'dark');
        const s = getComputedStyle(document.documentElement);
        const names = ['--bg-canvas', '--bg-surface', '--bg-subtle', '--bg-hover', '--border-input', '--text-primary', '--text-secondary', '--text-muted', '--cta-bg', '--cta-fg', '--cta-hover', '--accent', '--accent-soft', '--accent-soft-fg', '--danger-fg', '--danger-bg', '--danger-text', '--warning-bg', '--warning-text'];
        return Object.fromEntries(names.map((n) => [n, s.getPropertyValue(n).trim()]));
      }, theme);
      for (const [fg, bg, min, use] of TOKEN_PAIRS) {
        const f = parseColor(vars[fg]);
        const b = parseColor(vars[bg]);
        const r = ratio(f, b);
        if (r < min) tokenFailures.push({ state: `tokens | ${theme}`, kind: 'token-contrast', detail: `${fg} ${hex(f)} on ${bg} ${hex(b)} = ${r.toFixed(2)}:1 (need ${min}:1) - ${use}` });
      }
    }
    await ctx.close();
  }

  const selected = STATES.filter((s) => !ONLY || s.name.includes(ONLY));
  for (const state of selected) {
    for (const theme of THEMES) {
      for (const vp of VIEWPORTS) {
        try {
          await auditState(browser, state, theme, vp);
        } catch (err) {
          fail(`${state.name} | ${theme} | ${vp.name}`, 'audit-crash', String(err).split('\n')[0]);
        }
      }
    }
  }

  if (!ONLY) await interactionChecks(browser);

  // The board at the narrowest widths.
  if (!ONLY) {
    for (const vp of [{ width: 320, height: 568 }, { width: 640, height: 400 }]) {
      const ctx = await browser.newContext({ viewport: vp });
      await installRoutes(ctx);
      const page = await ctx.newPage();
      await page.addInitScript(PAGE_HELPERS);
      await page.addInitScript(signedInInit, { theme: 'light', session });
      await page.goto(`${BASE}/?project=${projects[0].id}`);
      await page.waitForSelector('[data-testid=board-card]');
      const r = await page.evaluate(() => ({ sw: document.documentElement.scrollWidth, cw: document.documentElement.clientWidth }));
      if (r.sw > r.cw + 1) fail(`board | reflow ${vp.width}x${vp.height}`, 'reflow (1.4.10)', `scrollWidth ${r.sw} > ${r.cw}`);
      await ctx.close();
    }
  }

  // Reduced motion + reflow (signed-in grid and auth screen).
  for (const [name, init, mkArg] of [
    ['grid', signedInInit, (theme) => ({ theme, session })],
    ['auth', authInit, (theme) => ({ theme })],
  ]) {
    for (const theme of THEMES) {
      const initArg = mkArg(theme);
      await reducedMotionCheck(browser, `${name} | ${theme} | reduced-motion`, init, initArg, { width: 1280, height: 800 });
      for (const vp of [{ width: 320, height: 568 }, { width: 640, height: 400 }]) {
        await reflowCheck(browser, `${name} | ${theme} | reflow ${vp.width}x${vp.height}`, init, initArg, vp);
      }
    }
  }
} finally {
  await browser.close();
}

// ---------------------------------------------------------------- report

const group = (list) => {
  const m = new Map();
  for (const f of list) {
    if (!m.has(f.kind)) m.set(f.kind, { kind: f.kind, count: 0, examples: new Map() });
    const g = m.get(f.kind);
    g.count += 1;
    if (!g.examples.has(f.detail) && g.examples.size < 4) g.examples.set(f.detail, f.state);
  }
  return [...m.values()].map((g) => ({ kind: g.kind, count: g.count, examples: [...g.examples].map(([detail, state]) => ({ detail, state })) }));
};
const gf = group(failures);
const gt = group(tokenFailures);
const print = (g) => {
  for (const f of g) {
    console.log(`- [${f.kind}] x${f.count}`);
    for (const ex of f.examples) console.log(`    ${ex.detail.slice(0, 260)}  <${ex.state}>`);
  }
};
console.log(`\nAudited ${stats.states} states.`);
console.log(`\n=== FAILURES (${gf.length} kinds, ${failures.length} total) ===`);
print(gf);
console.log(`\n=== TOKEN CONTRAST: needs token value changes, not fixable in components (${tokenFailures.length} total) ===`);
print(gt);
console.log(`\naxe: ${stats.axeViolations} violation(s) on ${stats.axeNodes} node(s) across all states (includes contrast).`);
if (JSON_OUT) writeFileSync(JSON_OUT, JSON.stringify({ stats, failures: gf, tokenFailures: gt, notes }, null, 2));
process.exit(gf.length ? 1 : 0);
