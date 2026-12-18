// Computes WCAG 2.x contrast ratios for token pairs in packages/shared/tokens.css.
// Usage: node apps/extension/scripts/contrast.mjs   (exits 1 if a pair fails)
import { readFileSync } from 'node:fs';

const css = readFileSync(new URL('../../../packages/shared/tokens.css', import.meta.url), 'utf8');
const block = (re) => Object.fromEntries([...css.match(re)[1].matchAll(/(--[\w-]+):\s*(#[0-9a-f]{6})\s*;/gi)].map((m) => [m[1], m[2]]));
const themes = { light: block(/:root \{([^}]*)\}/), dark: block(/\n\.dark \{([^}]*)\}/) };

const lum = (hex) => {
  const [r, g, b] = [1, 3, 5].map((i) => parseInt(hex.slice(i, i + 2), 16) / 255).map((c) => (c <= 0.03928 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4));
  return 0.2126 * r + 0.7152 * g + 0.0722 * b;
};
const ratio = (a, b) => {
  const [hi, lo] = [lum(a), lum(b)].sort((x, y) => y - x);
  return (hi + 0.05) / (lo + 0.05);
};

// [foreground, background, minimum, what]
const text = 4.5, ui = 3;
const pairs = [
  ['--text-primary', '--bg-canvas', text, 'body text'], ['--text-primary', '--bg-surface', text, 'body text'], ['--text-primary', '--bg-subtle', text, 'text on subtle'], ['--text-primary', '--bg-hover', text, 'text on hover'],
  ['--text-secondary', '--bg-surface', text, 'secondary text'], ['--text-secondary', '--bg-canvas', text, 'secondary text'], ['--text-secondary', '--bg-subtle', text, 'secondary on subtle'],
  ['--text-muted', '--bg-surface', text, 'muted text'], ['--text-muted', '--bg-canvas', text, 'muted text'], ['--text-muted', '--bg-subtle', text, 'muted on subtle'],
  ['--cta-fg', '--cta-bg', text, 'primary button label'], ['--cta-fg', '--cta-hover', text, 'primary button label (hover)'],
  ['--accent', '--bg-surface', text, 'link text'], ['--accent', '--bg-canvas', text, 'link text'],
  ['--accent-soft-fg', '--accent-soft', text, 'selected chip text'],
  ['--danger-fg', '--bg-surface', text, 'error text'], ['--danger-fg', '--bg-canvas', text, 'error text'], ['--danger-text', '--danger-bg', text, 'error banner text'],
  ['--warning-text', '--warning-bg', text, 'warning banner text'],
  ['--border-input', '--bg-surface', ui, 'input border'], ['--border-input', '--bg-canvas', ui, 'input border'], ['--border-input', '--bg-subtle', ui, 'input border'],
  ['--accent', '--bg-surface', ui, 'focus ring'], ['--accent', '--bg-canvas', ui, 'focus ring'], ['--accent', '--accent-soft', ui, 'focus ring on selected chip'],
  ['--accent-soft-fg', '--bg-surface', ui, 'selected chip border'], ['--cta-bg', '--bg-surface', ui, 'primary button boundary'],
  ['--danger-fg', '--danger-bg', ui, 'error icon/border on banner'], ['--warning-border', '--warning-bg', ui, 'warning border'],
];

let failed = 0;
for (const [name, tokens] of Object.entries(themes)) {
  console.log(`\n${name}`);
  for (const [fg, bg, min, what] of pairs) {
    const r = ratio(tokens[fg], tokens[bg]);
    const ok = r >= min;
    if (!ok) failed++;
    console.log(`${ok ? 'PASS' : 'FAIL'}  ${r.toFixed(2).padStart(5)}:1  (>=${min})  ${fg} ${tokens[fg]} on ${bg} ${tokens[bg]}  - ${what}`);
  }
}
console.log(`\n${failed} failing pair(s)`);
process.exit(failed ? 1 : 0);
