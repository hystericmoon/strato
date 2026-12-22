/** Pure geometry for area capture. The overlay runs inside a web page, so its return value is untrusted. */

export interface Rect {
  x: number;
  y: number;
  width: number;
  height: number;
}

export interface Selection {
  /** CSS px, relative to the visible viewport. */
  rect: Rect;
  dpr: number;
  viewport: { width: number; height: number };
}

const finite = (v: unknown): v is number => typeof v === 'number' && Number.isFinite(v);
const clamp = (v: number, min: number, max: number) => Math.min(max, Math.max(min, v));

/** Validates what the overlay returned and clamps the rectangle to the viewport. null = unusable. */
export function parseSelection(value: unknown): Selection | null {
  const { rect, dpr, viewport } = (value ?? {}) as Partial<Selection>;
  if (!rect || !viewport || !finite(dpr) || dpr <= 0) return null;
  const { x, y, width, height } = rect;
  const { width: vw, height: vh } = viewport;
  if (![x, y, width, height, vw, vh].every(finite) || vw < 1 || vh < 1) return null;
  const left = clamp(x, 0, vw);
  const top = clamp(y, 0, vh);
  const right = clamp(x + width, 0, vw);
  const bottom = clamp(y + height, 0, vh);
  if (right - left < 1 || bottom - top < 1) return null;
  return { rect: { x: left, y: top, width: right - left, height: bottom - top }, dpr, viewport: { width: vw, height: vh } };
}

/**
 * The selection in screenshot pixels. Scales by the screenshot's real width rather than `dpr`:
 * page zoom and rounding make the two differ.
 */
export function cropRegion({ rect, viewport }: Selection, bitmapWidth: number, bitmapHeight: number): Rect {
  const scale = bitmapWidth / viewport.width;
  const left = clamp(Math.round(rect.x * scale), 0, bitmapWidth - 1);
  const top = clamp(Math.round(rect.y * scale), 0, bitmapHeight - 1);
  const right = clamp(Math.round((rect.x + rect.width) * scale), left + 1, bitmapWidth);
  const bottom = clamp(Math.round((rect.y + rect.height) * scale), top + 1, bitmapHeight);
  return { x: left, y: top, width: right - left, height: bottom - top };
}
