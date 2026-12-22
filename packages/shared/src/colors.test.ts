import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { test } from 'node:test';
import { colorFamily, dominantColors } from './colors.ts';

const hex = (h: string) => [0, 2, 4].map((i) => parseInt(h.slice(i, i + 2), 16)) as [number, number, number];
/** RGBA pixels from [hex, count] pairs. */
const pixels = (...parts: [string, number][]) =>
  parts.flatMap(([h, n]) => Array.from({ length: n }, () => [...hex(h), 255]).flat());

test('colorFamily names colours the way people do', () => {
  const expected: Record<string, string | null> = {
    '1d4ed8': 'blue', '0ea5e9': 'blue', '0f766e': 'teal', '06b6d4': 'teal', d9a21b: 'yellow',
    c2410c: 'orange', '78350f': 'orange', be185d: 'pink', f9a8d4: 'pink', '6d28d9': 'violet',
    ef4444: 'red', ff0000: 'red', '15803d': 'green', '84cc16': 'green', '111114': 'black',
    ffffff: 'white', f4f4f5: 'white', '9ca3af': null, '52525b': null,
  };
  for (const [h, family] of Object.entries(expected)) assert.equal(colorFamily(...hex(h)), family, h);
});

test('a small accent counts, stray pixels do not', () => {
  assert.deepEqual(dominantColors(pixels(['ffffff', 900], ['0f766e', 90], ['ff0000', 10])), ['white', 'teal']);
});

test('black text on white is not "black"', () => {
  assert.deepEqual(dominantColors(pixels(['ffffff', 850], ['09090b', 150])), ['white']);
});

test('transparent and empty images have no colours', () => {
  assert.deepEqual(dominantColors([255, 0, 0, 0]), []);
  assert.deepEqual(dominantColors([]), []);
});

test('the edge function has an identical copy of colors.ts', () => {
  const read = (path: string) => readFileSync(new URL(path, import.meta.url));
  assert.ok(
    read('./colors.ts').equals(read('../../../supabase/functions/_shared/colors.ts')),
    'Run: cp packages/shared/src/colors.ts supabase/functions/_shared/colors.ts',
  );
});
