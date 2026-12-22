/**
 * Colour families of a JPEG or PNG. The bytes are attacker controlled, so the size
 * is checked from the header before anything is decoded.
 */
import { decode as decodePng } from 'npm:fast-png@8.0.0';
import jpeg from 'npm:jpeg-js@0.4.4';
import { type ColorFamily, dominantColors } from './colors.ts';

/** Previews are 1200x630, or twice that (3 MP). Running out of the 256 MB would lose the metadata too. */
export const MAX_PIXELS = 3_300_000;
/** Progressive JPEGs have about 10 scans. Thousands of tiny ones would burn the CPU limit. */
export const MAX_JPEG_SCANS = 32;
/**
 * Decoding a JPEG takes about 20 bytes per sample, and colour channels are usually stored
 * at half size: this allows 3.3 MP at 4:2:0 or 4:2:2, and 2.2 MP at 4:4:4.
 */
export const MAX_JPEG_SAMPLES = 6_700_000;
/** Backstop. jpeg-js counts about half of what it really uses. */
const MAX_JPEG_MEMORY_MB = 72;
const PNG_SIGNATURE = [0x89, 0x50, 0x4e, 0x47, 0x0d, 0x0a, 0x1a, 0x0a];

export interface ImageHeader {
  format: 'jpeg' | 'png';
  width: number;
  height: number;
}

const u16 = (b: Uint8Array, o: number) => (b[o] << 8) | b[o + 1];
const u32 = (b: Uint8Array, o: number) => u16(b, o) * 65536 + u16(b, o + 2);

/** Format (by magic bytes) and dimensions, or null if this is not a JPEG or PNG we can read. */
export function imageHeader(b: Uint8Array): ImageHeader | null {
  if (b.length >= 33 && PNG_SIGNATURE.every((v, i) => b[i] === v)) {
    if (u32(b, 8) !== 13 || String.fromCharCode(...b.subarray(12, 16)) !== 'IHDR') return null;
    return { format: 'png', width: u32(b, 16), height: u32(b, 20) };
  }
  const o = jpegFrame(b);
  return o === null ? null : { format: 'jpeg', width: u16(b, o + 7), height: u16(b, o + 5) };
}

/** Where a JPEG's frame header starts, or null if there is none we can read. */
function jpegFrame(b: Uint8Array): number | null {
  if (b[0] !== 0xff || b[1] !== 0xd8) return null;
  let o = 2;
  while (o + 4 <= b.length && b[o] === 0xff) {
    const marker = b[o + 1];
    if (marker === 0xff) o += 1; // fill byte
    else if (marker === 0x01 || (marker >= 0xd0 && marker <= 0xd8)) o += 2; // no payload
    else if (marker === 0xd9 || marker === 0xda) return null; // image data before a frame header
    else if (marker >= 0xc0 && marker <= 0xc2) { // baseline, extended, progressive
      return o + 9 > b.length ? null : o;
    } else o += 2 + u16(b, o + 2);
  }
  return null;
}

/** Samples to decode: every channel at its own resolution. */
function jpegSamples(b: Uint8Array, frame: number): number {
  const factors = Array.from({ length: b[frame + 9] }, (_, i) => b[frame + 11 + i * 3]);
  const h = factors.map((f) => f >> 4);
  const v = factors.map((f) => f & 15);
  const perPixel = h.reduce((sum, x, i) => sum + x * v[i], 0) / (Math.max(...h) * Math.max(...v));
  return u16(b, frame + 5) * u16(b, frame + 7) * perPixel;
}

/** Every place a JPEG marker could be, so the scan count can't be under-reported. */
function markerPositions(b: Uint8Array, marker: number): number[] {
  const out: number[] = [];
  for (let i = b.indexOf(0xff); i !== -1; i = b.indexOf(0xff, i + 1)) {
    if (b[i + 1] === marker) out.push(i);
  }
  return out;
}

function jpegPixels(b: Uint8Array): Uint8Array | null {
  const frame = jpegFrame(b);
  if (frame === null || !(jpegSamples(b, frame) <= MAX_JPEG_SAMPLES)) return null;
  const scans = markerPositions(b, 0xda);
  if (scans.length === 0 || scans.length > MAX_JPEG_SCANS) return null;
  // No end-of-image after the last scan: the file is cut off.
  if ((markerPositions(b, 0xd9).at(-1) ?? -1) < scans.at(-1)!) return null;
  return jpeg.decode(b, {
    useTArray: true,
    formatAsRGBA: true,
    tolerantDecoding: false,
    maxResolutionInMP: MAX_PIXELS / 1e6,
    maxMemoryUsageInMB: MAX_JPEG_MEMORY_MB,
  }).data;
}

/** Size of the decompressed scanlines (with their filter bytes) that IHDR promises. */
function scanlineBytes(width: number, height: number, bits: number, interlaced: boolean): number {
  const passes = interlaced
    ? [[0, 0, 8, 8], [4, 0, 8, 8], [0, 4, 4, 8], [2, 0, 4, 4], [0, 2, 2, 4], [1, 0, 2, 2], [0, 1, 1, 2]]
    : [[0, 0, 1, 1]];
  let total = 0;
  for (const [x, y, dx, dy] of passes) {
    const w = Math.ceil((width - x) / dx);
    const h = Math.ceil((height - y) / dy);
    if (w > 0 && h > 0) total += h * (1 + Math.ceil((w * bits) / 8));
  }
  return total;
}

/** True if the zlib stream inflates to exactly `size` bytes. Stops as soon as it exceeds it. */
async function inflatesTo(parts: Uint8Array[], size: number): Promise<boolean> {
  const reader = new Blob(parts as BlobPart[]).stream()
    .pipeThrough(new DecompressionStream('deflate')).getReader();
  let total = 0;
  while (true) {
    const { done, value } = await reader.read();
    if (done) return total === size;
    total += value.byteLength;
    if (total > size) {
      await reader.cancel().catch(() => {});
      return false;
    }
  }
}

/**
 * The PNG with only the chunks needed for pixels, or null if it is cut off, malformed
 * or a decompression bomb. fast-png inflates without any limit (IDAT and iCCP), so
 * both are dealt with here first.
 */
async function safePng(b: Uint8Array): Promise<Uint8Array | null> {
  const depth = b[24];
  const channels = [1, 0, 3, 1, 2, 0, 4][b[25]];
  const interlaced = b[28] === 1;
  // fast-png scrambles interlaced images with less than 8 bits per sample.
  if (!channels || ![1, 2, 4, 8, 16].includes(depth) || (interlaced && depth < 8)) return null;

  const keep: Uint8Array[] = [b.subarray(0, 8)];
  const idat: Uint8Array[] = [];
  const once = new Set<string>();
  for (let o = 8; o + 12 <= b.length;) {
    const length = u32(b, o);
    const end = o + 12 + length;
    if (end > b.length) return null;
    const type = String.fromCharCode(...b.subarray(o + 4, o + 8));
    if (type === 'IHDR' || type === 'PLTE' || type === 'tRNS') {
      // A second IHDR would change the size after it was checked.
      if (once.has(type) || (type === 'IHDR') !== (o === 8)) return null;
      once.add(type);
    }
    if (type === 'IDAT') idat.push(b.subarray(o + 8, o + 8 + length));
    if (['IHDR', 'PLTE', 'tRNS', 'IDAT', 'IEND'].includes(type)) keep.push(b.subarray(o, end));
    if (type === 'IEND') {
      const size = scanlineBytes(u32(b, 16), u32(b, 20), depth * channels, interlaced);
      if (!await inflatesTo(idat, size)) return null;
      return new Uint8Array(await new Blob(keep as BlobPart[]).arrayBuffer());
    }
    o = end;
  }
  return null;
}

/** Any PNG colour type and bit depth as 8-bit RGBA. */
async function pngPixels(b: Uint8Array): Promise<Uint8Array | null> {
  const clean = await safePng(b);
  if (!clean) return null;
  const { width, height, data, depth, channels, palette, transparency } = decodePng(clean);
  const rgba = new Uint8Array(width * height * 4);
  const max = (1 << depth) - 1;
  // Below 8 bits, samples stay packed and each row starts on a new byte.
  const rowBytes = Math.ceil((width * channels * depth) / 8);
  const sample = (x: number, y: number, c: number) => {
    if (depth >= 8) return data[(y * width + x) * channels + c];
    const bit = x * depth;
    return (data[y * rowBytes + (bit >> 3)] >> (8 - depth - (bit % 8))) & max;
  };
  const to8 = (v: number) => (depth === 16 ? v >> 8 : depth === 8 ? v : (v * 255) / max);

  let o = 0;
  for (let y = 0; y < height; y++) {
    for (let x = 0; x < width; x++, o += 4) {
      if (palette) {
        const entry = palette[sample(x, y, 0)];
        if (!entry) continue; // index outside the palette: leave transparent
        rgba[o] = entry[0];
        rgba[o + 1] = entry[1];
        rgba[o + 2] = entry[2];
        rgba[o + 3] = entry[3] ?? 255;
        continue;
      }
      const grey = channels < 3;
      for (let c = 0; c < 3; c++) rgba[o + c] = to8(sample(x, y, grey ? 0 : c));
      if (channels === 2 || channels === 4) rgba[o + 3] = to8(sample(x, y, channels - 1));
      else {
        // tRNS names one fully transparent colour.
        const keyed = transparency !== undefined && transparency.every((v, c) => sample(x, y, c) === v);
        rgba[o + 3] = keyed ? 0 : 255;
      }
    }
  }
  return rgba;
}

/** Never throws: anything that can't be analysed safely has no colours. */
export async function imageColors(bytes: Uint8Array): Promise<ColorFamily[]> {
  try {
    const header = imageHeader(bytes);
    if (!header) return [];
    const pixels = header.width * header.height;
    if (!(pixels > 0 && pixels <= MAX_PIXELS)) return [];
    const rgba = header.format === 'jpeg' ? jpegPixels(bytes) : await pngPixels(bytes);
    return rgba ? dominantColors(rgba) : [];
  } catch {
    return [];
  }
}
