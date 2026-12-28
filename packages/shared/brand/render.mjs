// Regenerates every raster (and copied) logo asset from strato-mark.svg and strato-tile.svg:
//
//   node packages/shared/brand/render.mjs
//
// Needs Playwright with Chromium available on the machine. It is deliberately not a
// project dependency. The Android vector drawables are hand-written, not generated.
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs';
import { createRequire } from 'node:module';
import { fileURLToPath } from 'node:url';

const { chromium } = createRequire(import.meta.url)('playwright');
const root = fileURLToPath(new URL('../../../', import.meta.url));
const read = (name) => readFileSync(new URL(name, import.meta.url), 'utf8');

const markSvg = read('strato-mark.svg');
const tileSvg = read('strato-tile.svg');
const blue = tileSvg.match(/fill="(#1d4ed8)"/i)[1];
const rects = [...markSvg.matchAll(/<rect x="([\d.]+)" y="([\d.]+)" width="([\d.]+)" height="([\d.]+)" rx="([\d.]+)"\/>/g)]
  .map((m) => m.slice(1).map(Number));
if (rects.length !== 3) throw new Error('Expected three bars in strato-mark.svg');

const svg = (size, body) =>
  `<svg xmlns="http://www.w3.org/2000/svg" viewBox="0 0 ${size} ${size}" aria-hidden="true">${body}</svg>\n`;
const rect = (x, y, w, h, rx) => `<rect x="${x}" y="${y}" width="${w}" height="${h}" rx="${rx}"/>`;

/** Mark in white, its 24-unit box `box` wide, centred in a `size` square. */
function mark(size, box) {
  const offset = (size - box) / 2;
  const bars = rects.map((r) => rect(...r)).join('');
  return `<g transform="translate(${offset} ${offset}) scale(${box / 24})" fill="#ffffff">${bars}</g>`;
}

/** Tile of `side` centred in a `size` canvas; circle when `round`. */
function tile(size, side, round = false) {
  const offset = (size - side) / 2;
  const radius = side * (round ? 0.5 : 0.23);
  return `<rect x="${offset}" y="${offset}" width="${side}" height="${side}" rx="${radius}" fill="${blue}"/>${mark(size, side * 0.54)}`;
}

/**
 * Tile for 16px (and its 2x): the visible mark is 75% of the tile and every bar edge
 * sits on a whole pixel (3px bars, 1px gaps).
 */
function smallTile() {
  const scale = 12 / 20;
  const bars = rects.map(([x, , w, h], i) => {
    const height = Math.round(h * scale);
    return rect(Math.round(2 + (x - 2) * scale), 2 + i * (height + 1), Math.round(w * scale), height, height / 2);
  });
  return svg(16, `<rect width="16" height="16" rx="3.68" fill="${blue}"/><g fill="#ffffff">${bars.join('')}</g>`);
}

const browser = await chromium.launch();
const page = await browser.newPage();

async function png(path, size, source) {
  await page.setViewportSize({ width: size, height: size });
  await page.setContent(
    `<style>html,body{margin:0}svg{display:block;width:${size}px;height:${size}px}</style>${source}`,
  );
  mkdirSync(new URL('.', `file://${root}${path}`), { recursive: true });
  await page.screenshot({ path: root + path, omitBackground: true });
}

function file(path, content) {
  mkdirSync(new URL('.', `file://${root}${path}`), { recursive: true });
  writeFileSync(root + path, content);
}

// Web
file('apps/web/public/favicon.svg', smallTile());
await png('apps/web/public/favicon-32.png', 32, smallTile());
// iOS applies its own mask, so this one is a full-bleed square.
await png('apps/web/public/apple-touch-icon.png', 180, svg(180, `<rect width="180" height="180" fill="${blue}"/>${mark(180, 180 * 0.54)}`));

// Link preview (og:image), 1200x630. The mark bleeds off the right edge.
const fontFace = (family, weight, name) =>
  `@font-face{font-family:'${family}';font-weight:${weight};src:url(data:font/ttf;base64,${readFileSync(
    `${root}apps/android/app/src/main/res/font/${name}`,
  ).toString('base64')})}`;
await page.setViewportSize({ width: 1200, height: 630 });
await page.setContent(`<style>
  ${fontFace('Jakarta', 700, 'plus_jakarta_sans_bold.ttf')}
  html,body{margin:0}
  body{position:relative;width:1200px;height:630px;overflow:hidden;background:${blue};color:#fff;font:700 62px/1.14 Jakarta;letter-spacing:-.025em}
  .art{position:absolute;left:760px;top:-5px;width:640px;height:640px;opacity:.16}
  .brand{position:absolute;left:80px;top:72px;display:flex;align-items:center;gap:20px;font-size:44px}
  .brand svg{width:60px;height:60px}
  p{position:absolute;left:80px;bottom:72px;margin:0}
</style>
<svg class="art" viewBox="0 0 24 24">${mark(24, 24)}</svg>
<div class="brand"><svg viewBox="0 0 24 24">${mark(24, 24)}</svg>Strato</div>
<p>Save what inspires you.<br>Find it by what<br>you remember.</p>`);
await page.evaluate(() => document.fonts.ready);
await page.screenshot({ path: `${root}apps/web/public/og-image.png` });

// Chrome extension
const icons = 'apps/extension/public/icons';
file(`${icons}/tile.svg`, tileSvg);
await png(`${icons}/icon16.png`, 16, smallTile());
await png(`${icons}/icon48.png`, 48, tileSvg);
// Chrome Web Store guidance: 96px artwork with 16px transparent padding.
await png(`${icons}/icon128.png`, 128, svg(128, tile(128, 96)));

// Android legacy launcher icons (API 24 and 25), on the 48dp launcher grid
for (const [density, size] of Object.entries({ mdpi: 48, hdpi: 72, xhdpi: 96, xxhdpi: 144, xxxhdpi: 192 })) {
  const dir = `apps/android/app/src/main/res/mipmap-${density}`;
  await png(`${dir}/ic_launcher.png`, size, svg(size, tile(size, (size * 40) / 48)));
  await png(`${dir}/ic_launcher_round.png`, size, svg(size, tile(size, (size * 44) / 48, true)));
}

await browser.close();
