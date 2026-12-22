// Self-contained on purpose: supabase/functions/_shared/colors.ts is a byte-for-byte copy.

/** Colour families a reference can be found by, in the order the filter shows them. */
export const COLOR_FAMILIES = [
  'red', 'orange', 'yellow', 'green', 'teal', 'blue', 'violet', 'pink', 'black', 'white',
] as const;
export type ColorFamily = (typeof COLOR_FAMILIES)[number];

/** Same limit as the check on `items.colors`. */
export const MAX_COLORS = 4;

/** Upper hue bound (OKLCH degrees) of each family. Pink wraps around 0. */
const HUES: [number, ColorFamily][] = [
  [12, 'pink'], [34, 'red'], [66, 'orange'], [115, 'yellow'], [168, 'green'],
  [225, 'teal'], [280, 'blue'], [320, 'violet'], [360, 'pink'],
];

const linear = (v: number) => {
  const c = v / 255;
  return c <= 0.04045 ? c / 12.92 : ((c + 0.055) / 1.055) ** 2.4;
};

/** The family a colour belongs to, or null for greys, which nobody remembers. */
export function colorFamily(r: number, g: number, b: number): ColorFamily | null {
  const [lr, lg, lb] = [linear(r), linear(g), linear(b)];
  const l = Math.cbrt(0.4122214708 * lr + 0.5363325363 * lg + 0.0514459929 * lb);
  const m = Math.cbrt(0.2119034982 * lr + 0.6806995451 * lg + 0.1073969566 * lb);
  const s = Math.cbrt(0.0883024619 * lr + 0.2817188376 * lg + 0.6299787005 * lb);
  const L = 0.2104542553 * l + 0.793617785 * m - 0.0040720468 * s;
  const A = 1.9779984951 * l - 2.428592205 * m + 0.4505937099 * s;
  const B = 0.0259040371 * l + 0.7827717662 * m - 0.808675766 * s;
  const chroma = Math.hypot(A, B);
  if (L < 0.25) return 'black';
  if (chroma < 0.055) return L > 0.94 ? 'white' : null;
  const hue = ((Math.atan2(B, A) * 180) / Math.PI + 360) % 360;
  return HUES.find(([max]) => hue < max)![1];
}

/**
 * Families present in RGBA pixels, most common first. An accent counts from 3% of the
 * image, because one button is what people remember. Black and white need 30%, since
 * almost every screenshot has some of both.
 */
export function dominantColors(rgba: ArrayLike<number>, maxSamples = 20_000): ColorFamily[] {
  const pixels = Math.floor(rgba.length / 4);
  const step = Math.max(1, Math.floor(pixels / maxSamples));
  const counts = new Map<ColorFamily, number>();
  let seen = 0;
  for (let i = 0; i < pixels; i += step) {
    const o = i * 4;
    if (rgba[o + 3] < 128) continue;
    seen += 1;
    const family = colorFamily(rgba[o], rgba[o + 1], rgba[o + 2]);
    if (family) counts.set(family, (counts.get(family) ?? 0) + 1);
  }
  return [...counts]
    .filter(([f, n]) => n / seen >= (f === 'black' || f === 'white' ? 0.3 : 0.03))
    .sort((a, b) => b[1] - a[1])
    .slice(0, MAX_COLORS)
    .map(([f]) => f);
}
