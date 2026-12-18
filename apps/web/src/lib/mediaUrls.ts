export interface SignedEntry {
  url: string;
  expiresAt: number;
}

export type SignBatch = (paths: string[]) => Promise<Map<string, string>>;

/**
 * In-memory cache of signed media URLs. Signs missing/expiring paths in one batch
 * and treats entries as stale `refreshMarginMs` before they actually expire.
 */
export class SignedUrlCache {
  private entries = new Map<string, SignedEntry>();

  private readonly sign: SignBatch;
  private readonly ttlSeconds: number;
  private readonly refreshMarginMs: number;
  private readonly now: () => number;

  constructor(
    sign: SignBatch,
    ttlSeconds: number,
    refreshMarginMs = 5 * 60 * 1000,
    now: () => number = Date.now
  ) {
    this.sign = sign;
    this.ttlSeconds = ttlSeconds;
    this.refreshMarginMs = refreshMarginMs;
    this.now = now;
  }

  get(path: string): string | undefined {
    const entry = this.entries.get(path);
    return entry && entry.expiresAt - this.refreshMarginMs > this.now() ? entry.url : undefined;
  }

  /** Paths that need (re)signing. */
  stale(paths: Iterable<string>): string[] {
    const out = new Set<string>();
    for (const p of paths) if (p && this.get(p) === undefined) out.add(p);
    return [...out];
  }

  /** Ensures every path is signed; returns true when anything changed. */
  async ensure(paths: Iterable<string>): Promise<boolean> {
    const missing = this.stale(paths);
    if (missing.length === 0) return false;
    const signed = await this.sign(missing);
    const expiresAt = this.now() + this.ttlSeconds * 1000;
    for (const [path, url] of signed) this.entries.set(path, { url, expiresAt });
    return signed.size > 0;
  }

  /** Earliest time at which a cached entry becomes stale, or null when empty. */
  nextRefreshAt(): number | null {
    let min: number | null = null;
    for (const e of this.entries.values()) {
      const t = e.expiresAt - this.refreshMarginMs;
      if (min === null || t < min) min = t;
    }
    return min;
  }

  clear(): void {
    this.entries.clear();
  }
}
