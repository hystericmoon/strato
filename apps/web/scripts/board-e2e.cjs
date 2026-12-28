/**
 * Browser test of the project board against a mocked, stateful backend.
 *
 * LOCAL ONLY, like a11y-audit.mjs: needs Playwright and a running dev server with dummy
 * Supabase values (see the notes there). CI does not run it.
 *   [BASE=http://localhost:5173] [SHOTS=<dir>] node apps/web/scripts/board-e2e.cjs
 */
const { chromium } = require('playwright');
const assert = require('node:assert/strict');
const BASE = process.env.BASE || 'http://localhost:5173';
const SHOTS = process.env.SHOTS || require('node:fs').mkdtempSync(require('node:path').join(require('node:os').tmpdir(), 'strato-board-'));
const USER = { id: '00000000-0000-4000-8000-000000000001', email: 'maya@example.com' };
const b64 = (o) => Buffer.from(JSON.stringify(o)).toString('base64url');
const session = { access_token: `${b64({ alg: 'HS256' })}.${b64({ sub: USER.id, exp: 4102444800, role: 'authenticated' })}.s`, refresh_token: 'r', token_type: 'bearer', expires_in: 3600, expires_at: 4102444800, user: { id: USER.id, email: USER.email, aud: 'authenticated', role: 'authenticated' } };
const now = '2026-06-01T12:00:00Z';
const mk = (i, title, o = {}) => ({ id: `3000000${i}-0000-4000-8000-000000000000`, user_id: USER.id, type: 'link', collection_id: null, url: `https://site${i}.example/x`, title, description: 'Scraped description of ' + title, note: null, image_url: `https://img.example/${i}.svg`, media_path: null, tags: ['t' + (i % 2)], is_favorite: false, source: 'web', patterns: null, platform: null, colors: [], created_at: `2026-05-${20 - i}T12:00:00Z`, updated_at: now, deleted_at: null, rev: i, ...o });
const items = [
  mk(1, 'Plan switcher with a plain summary', { note: 'Shows the new total before you commit.' }),
  mk(2, 'Pause instead of cancel', { note: 'Offers a way back.' }),
  mk(3, 'Invoice history table'),
  mk(4, 'Surprise proration modal', { note: 'Numbers appear only after confirming.' }),
  mk(5, 'Calm confirmation screen'),
  mk(6, 'Why we bill annually', { type: 'note', url: null, image_url: null, note: 'Internal reasoning.' }),
];
const svg = (i) => `<svg xmlns="http://www.w3.org/2000/svg" width="480" height="${[320, 260, 420, 300, 280, 300][i % 6]}"><rect width="100%" height="100%" fill="hsl(${i * 61},35%,72%)"/><rect x="24" y="24" width="200" height="22" fill="#fff"/><rect x="24" y="70" width="432" height="120" rx="8" fill="#fff" opacity=".7"/></svg>`;

function backend({ missing = false } = {}) {
  const db = { projects: [], project_items: [] };
  const writes = [];
  let n = 0;
  async function install(ctx) {
    const json = (route, body, status = 200) => route.fulfill({ status, contentType: 'application/json', body: JSON.stringify(body) });
    await ctx.route('**/auth/v1/**', (r) => json(r, r.request().url().includes('/user') ? session.user : session));
    await ctx.route('**/realtime/**', (r) => r.abort());
    await ctx.route(/fonts\.(googleapis|gstatic)/, (r) => r.abort());
    await ctx.route('https://img.example/**', (r) => r.fulfill({ contentType: 'image/svg+xml', body: svg(+r.request().url().match(/(\d+)\.svg/)[1]) }));
    await ctx.route('**/rest/v1/**', (route) => {
      const req = route.request();
      const url = new URL(req.url());
      const table = url.pathname.split('/').pop();
      const method = req.method();
      if (table === 'items') return json(route, items);
      if (!db[table]) return json(route, []);
      if (missing) return json(route, { code: 'PGRST205', message: `Could not find the table 'public.${table}' in the schema cache` }, 404);
      const match = (row) => [...url.searchParams].every(([k, v]) => v.startsWith('eq.') ? String(row[k]) === v.slice(3) : v === 'is.null' ? row[k] == null : true);
      const single = (req.headers().accept || '').includes('pgrst.object');
      if (method === 'GET') return json(route, db[table].filter(match));
      const body = req.postDataJSON();
      writes.push({ method, table, body, query: url.search });
      let out;
      if (method === 'POST') {
        let row = url.searchParams.get('on_conflict') && db[table].find((r) => r.project_id === body.project_id && r.item_id === body.item_id);
        if (row) Object.assign(row, body);
        else { row = { id: `4000000${++n}`.slice(-8) + '-0000-4000-8000-000000000000', user_id: USER.id, created_at: now, updated_at: now, deleted_at: null, rev: n, question: null, ...body }; db[table].push(row); }
        out = [row];
      } else { out = db[table].filter(match); out.forEach((r) => Object.assign(r, body)); }
      if (single) return json(route, out[0]);
      return route.fulfill({ status: 204, body: '' });
    });
  }
  return { db, writes, install };
}

async function open(browser, be, { theme = 'light', viewport = { width: 1280, height: 900 }, path = '/' } = {}) {
  const ctx = await browser.newContext({ viewport, deviceScaleFactor: 1 });
  await be.install(ctx);
  await ctx.addInitScript(([s, t]) => { localStorage.setItem('sb-example-auth-token', JSON.stringify(s)); localStorage.setItem('strato-theme', t); }, [session, theme]);
  const page = await ctx.newPage();
  const errors = [];
  page.on('pageerror', (e) => errors.push(String(e)));
  await page.goto(BASE + path);
  return { ctx, page, errors };
}

const lanes = (page) => page.evaluate(() => Object.fromEntries([...document.querySelectorAll('main section')].map((s) => [s.querySelector('h2').textContent, [...s.querySelectorAll('h3')].map((h) => h.textContent)])));
const expectLanes = async (page, steal, learn, avoid) => {
  await page.waitForTimeout(200);
  assert.deepEqual(await lanes(page), { 'Steal this': steal, 'Learn from': learn, Avoid: avoid });
};
const A = items[0].title, B = items[1].title, C = items[2].title, D = items[3].title;
const menu = async (page, title, choice) => {
  await page.getByRole('button', { name: `Move or remove ${title}` }).click();
  await page.getByRole('menu').getByRole(choice.startsWith('Move') || choice.startsWith('Remove') ? 'menuitem' : 'menuitemradio', { name: choice }).click();
};
const snack = (page) => page.locator('[data-testid=strato-snackbar]');
const ok = (m) => console.log('ok  ' + m);

(async () => {
  const browser = await chromium.launch();
  const be = backend();
  const { page, errors } = await open(browser, be, { viewport: { width: 1280, height: 1700 } });
  const nav = page.getByRole('navigation', { name: 'Projects' });
  await nav.getByText('No projects yet.').waitFor();
  await nav.getByRole('button', { name: 'New project' }).click();
  const dlg = page.getByRole('dialog', { name: 'New project' });
  await dlg.getByRole('button', { name: 'Create' }).click();
  await dlg.getByText('Enter a project name.').waitFor();
  await dlg.getByLabel('Project name').fill('Billing redesign');
  await dlg.getByRole('button', { name: 'Create' }).click();
  await page.getByRole('heading', { level: 1, name: 'Billing redesign' }).waitFor();
  const projectId = be.db.projects[0].id;
  await page.waitForFunction((id) => location.search === `?project=${id}`, projectId);
  await page.getByRole('heading', { name: "Sort what you've saved" }).waitFor();
  assert.equal(await page.getByRole('button', { name: 'Present' }).count(), 0);
  assert.equal(await page.getByRole('group', { name: 'Layout view mode' }).count(), 0);
  ok('create project, board opens, address set');

  await page.getByRole('button', { name: "Add the question you're answering" }).click();
  await page.getByLabel(/What are you trying/).fill('How might we make changing a plan feel safe?');
  await page.getByRole('button', { name: 'Save changes' }).click();
  await page.getByText('How might we make changing a plan feel safe?').waitFor();
  ok('edit question');

  await page.getByRole('main').getByRole('button', { name: 'Add references' }).click();
  const add = page.getByRole('dialog', { name: 'Add references to Billing redesign' });
  const verdict = (t, v) => add.getByRole('group', { name: `Verdict for ${t}` }).getByRole('button', { name: v });
  await verdict(A, 'Steal this').click();
  await add.getByRole('status').filter({ hasText: 'Added to Steal this' }).waitFor();
  await verdict(B, 'Steal this').click();
  await verdict(C, 'Learn from').click();
  await verdict(D, 'Steal this').click();
  await verdict(D, 'Avoid').click();
  await add.getByRole('status').filter({ hasText: 'Moved to Avoid' }).waitFor();
  await verdict(items[4].title, 'Learn from').click();
  await verdict(items[4].title, 'Learn from').click();
  assert.equal(await verdict(items[4].title, 'Learn from').getAttribute('aria-pressed'), 'false');
  await page.waitForTimeout(400);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: `${SHOTS}/add-dialog-desktop-light.png` });
  await page.setViewportSize({ width: 1280, height: 1700 });
  await add.getByRole('button', { name: 'Done' }).click();
  await expectLanes(page, [A, B], [C], [D]);
  ok('add references, move and remove inside dialog');

  await menu(page, B, 'Move up');
  await expectLanes(page, [B, A], [C], [D]);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), `Move or remove ${B}`);
  await page.getByRole('status').filter({ hasText: 'Moved to Steal this, 1 of 2' }).waitFor({ state: 'attached' });
  await menu(page, B, 'Move down');
  await expectLanes(page, [A, B], [C], [D]);
  ok('reorder by menu, focus and announcement');
  await menu(page, B, 'Learn from');
  await expectLanes(page, [A], [C, B], [D]);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), `Move or remove ${B}`);
  await page.getByRole('status').filter({ hasText: 'Moved to Learn from, 2 of 2' }).waitFor({ state: 'attached' });
  ok('move lane by menu');

  // Keyboard menu pattern.
  const trigger = page.getByRole('button', { name: `Move or remove ${A}` });
  const focused = () => page.evaluate(() => document.activeElement.textContent.replace(/[●○]/g, ''));
  await trigger.focus();
  await page.keyboard.press('Enter'); assert.equal(await focused(), 'Steal this');
  await page.keyboard.press('ArrowUp'); assert.equal(await focused(), 'Remove from project');
  await page.keyboard.press('Home'); assert.equal(await focused(), 'Steal this');
  await page.keyboard.press('End'); assert.equal(await focused(), 'Remove from project');
  await page.keyboard.press('Escape'); assert.equal(await page.getByRole('menu').count(), 0);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('aria-label')), `Move or remove ${A}`);
  await page.keyboard.press('Enter'); await page.keyboard.press('Tab');
  assert.equal(await page.getByRole('menu').count(), 0);
  assert.notEqual(await page.evaluate(() => document.activeElement.tagName), 'BODY');
  await trigger.click(); await page.locator('h1').click();
  assert.equal(await page.getByRole('menu').count(), 0);
  ok('menu keyboard pattern, Tab and outside click close');

  const card = (t) => page.locator('[data-board-item]').filter({ hasText: t }).locator('article');
  const lane = (name) => page.locator('main section').filter({ has: page.getByRole('heading', { level: 2, name }) });
  const before = be.writes.length;
  await card(A).dragTo(card(A), { targetPosition: { x: 40, y: 20 } });
  await page.waitForTimeout(200);
  assert.equal(be.writes.length, before);
  ok('drop in place writes nothing');
  await card(A).dragTo(card(C), { targetPosition: { x: 40, y: 10 } });
  await expectLanes(page, [], [A, C, B], [D]);
  ok('drag between lanes, before a card');
  await card(B).dragTo(card(A), { targetPosition: { x: 40, y: 10 } });
  await expectLanes(page, [], [B, A, C], [D]);
  ok('drag within a lane');
  await card(B).dragTo(lane('Steal this').getByText('Nothing here yet.'));
  await expectLanes(page, [B], [A, C], [D]);
  ok('drag into an empty lane');

  await menu(page, C, 'Remove from project');
  await expectLanes(page, [B], [A], [D]);
  await snack(page).getByText('Removed from Billing redesign').waitFor();
  assert.ok(be.db.project_items.find((l) => l.item_id === items[2].id).deleted_at);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('data-item-open')), items[0].id);
  await snack(page).getByRole('button', { name: 'Undo' }).click();
  await expectLanes(page, [B], [A, C], [D]);
  assert.equal(be.db.project_items.find((l) => l.item_id === items[2].id).deleted_at, null);
  ok('remove + Undo, focus moves to neighbour');

  await page.reload();
  await page.getByRole('heading', { level: 1, name: 'Billing redesign' }).waitFor();
  await expectLanes(page, [B], [A, C], [D]);
  assert.equal(new URL(page.url()).searchParams.get('project'), projectId);
  ok('reload keeps ?project= and the board');

  const cmp = page.getByRole('main').getByRole('button', { name: /^Compare/ });
  assert.equal(await cmp.getAttribute('aria-disabled'), 'true');
  for (const t of [A, B, C, D]) await page.getByRole('checkbox', { name: `Select ${t} to compare` }).check();
  await page.getByRole('button', { name: 'Compare 4 selected' }).waitFor();
  await menu(page, D, 'Remove from project');
  await page.getByRole('button', { name: 'Compare 3 selected' }).waitFor();
  await snack(page).getByRole('button', { name: 'Undo' }).click();
  ok('selection labels and pruning');

  await page.getByRole('searchbox').fill('pause');
  await expectLanes(page, [B], [], []);
  await page.getByRole('button', { name: `Move or remove ${B}` }).click();
  assert.equal(await page.getByRole('menuitem', { name: 'Move down' }).getAttribute('aria-disabled'), 'true');
  assert.equal(await card(B).getAttribute('draggable'), 'false');
  await page.getByRole('menuitemradio', { name: 'Avoid' }).click();
  await expectLanes(page, [], [], [B]);
  assert.ok(new URL(page.url()).searchParams.get('project'));
  await page.getByRole('searchbox').fill('');
  await expectLanes(page, [], [A, C], [D, B]);
  await page.waitForTimeout(400);
  assert.equal(new URL(page.url()).search, `?project=${projectId}`);
  ok('search filters board; lane change appends at end');

  await menu(page, B, 'Steal this');
  await page.getByRole('button', { name: A, exact: true }).click();
  const detail = page.getByRole('dialog', { name: A });
  await detail.getByLabel('Billing redesign').selectOption('avoid');
  await detail.getByRole('button', { name: 'Save changes' }).click();
  await expectLanes(page, [B], [C], [D, A]);
  assert.equal(await page.evaluate(() => document.activeElement.getAttribute('data-item-open')), items[0].id);
  await page.getByRole('button', { name: A, exact: true }).click();
  await page.getByRole('dialog').getByLabel('Billing redesign').selectOption('');
  await page.getByRole('dialog').getByRole('button', { name: 'Save changes' }).click();
  await expectLanes(page, [B], [C], [D]);
  ok('detail dialog moves and removes');

  await page.getByRole('button', { name: `Select ${B} to compare` }).count();
  await page.waitForTimeout(5500);
  await page.evaluate(() => document.activeElement?.blur());
  await menu(page, C, 'Steal this');
  await menu(page, D, 'Avoid');
  await page.getByRole('main').getByRole('button', { name: 'Add references' }).click();
  await verdict(A, 'Learn from').click();
  await verdict(items[4].title, 'Steal this').click();
  await verdict(items[5].title, 'Learn from').click();
  await add.getByRole('button', { name: 'Done' }).click();
  await page.waitForTimeout(600);
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.screenshot({ path: `${SHOTS}/board-desktop-light.png` });
  await page.getByRole('button', { name: `Move or remove ${B}` }).click();
  await page.screenshot({ path: `${SHOTS}/card-menu-desktop-light.png` });
  await page.keyboard.press('Escape');

  // Tag in the drawer leaves the board.
  await page.getByRole('group', { name: 'Filter by tags' }).getByRole('button', { name: /#t1/ }).click();
  await page.getByRole('heading', { level: 1, name: 'All References' }).waitFor();
  await page.getByRole('button', { name: 'Remove tag filter t1' }).click();
  assert.equal(new URL(page.url()).searchParams.get('project'), null);
  ok('drawer tag leaves the board');

  await nav.getByRole('button', { name: 'Billing redesign', exact: true }).click();
  await nav.getByRole('button', { name: 'Delete project Billing redesign' }).click();
  await snack(page).getByText('Project deleted').waitFor();
  await page.getByRole('heading', { level: 1, name: 'All References' }).waitFor();
  await snack(page).getByRole('button', { name: 'Undo' }).click();
  await nav.getByRole('button', { name: 'Billing redesign', exact: true }).waitFor();
  ok('delete project + Undo');
  assert.deepEqual(errors, []);

  for (const [theme, viewport, name] of [['dark', { width: 1280, height: 900 }, 'board-desktop-dark'], ['light', { width: 375, height: 812 }, 'board-mobile-light'], ['dark', { width: 320, height: 640 }, 'board-320-dark']]) {
    const s = await open(browser, be, { theme, viewport, path: `/?project=${projectId}&item=${items[0].id}` });
    await s.page.getByRole('dialog').waitFor();
    await s.page.getByRole('button', { name: 'Close reference detail' }).click();
    await s.page.locator('[data-testid=board-card]').first().waitFor();
    await s.page.waitForTimeout(700);
    assert.equal(await s.page.evaluate(() => document.documentElement.scrollWidth <= document.documentElement.clientWidth), true);
    await s.page.screenshot({ path: `${SHOTS}/${name}.png`, fullPage: false });
    await s.ctx.close();
  }
  ok('?project= with ?item=; dark, mobile and 320px without horizontal scroll');

  for (const path of ['/?project=99999999-0000-4000-8000-000000000000', '/?project=nope']) {
    const s = await open(browser, be, { path });
    await snack(s.page).getByText("That project was deleted or isn't in this account.").waitFor();
    await s.page.getByRole('heading', { level: 1, name: 'All References' }).waitFor();
    assert.equal(new URL(s.page.url()).search, '');
    await s.ctx.close();
  }
  ok('unknown and malformed ?project= stripped with a message');

  const broken = backend({ missing: true });
  const s = await open(browser, broken);
  await s.page.locator('[data-testid=moodboard-card]').first().waitFor();
  assert.equal(await s.page.locator('[data-testid=moodboard-card]').count(), 6);
  const n2 = s.page.getByRole('navigation', { name: 'Projects' });
  await n2.getByText("Projects couldn't load.").waitFor();
  await n2.getByRole('button', { name: 'Retry' }).click();
  await n2.getByText("Projects couldn't load.").waitFor();
  await s.page.screenshot({ path: `${SHOTS}/projects-404-library.png` });
  await s.page.goto(`${BASE}/?project=${projectId}`);
  await s.page.getByRole('heading', { name: 'Unable to load this project' }).waitFor();
  assert.equal(new URL(s.page.url()).searchParams.get('project'), projectId);
  await s.page.getByRole('navigation', { name: 'Library scopes' }).getByRole('button', { name: /All References/ }).click();
  await s.page.locator('[data-testid=moodboard-card]').first().waitFor();
  assert.deepEqual(s.errors, []);
  ok('projects 404: library works, board shows error, param kept');
  await browser.close();
})().catch((e) => { console.error(e); process.exit(1); });
