import { scrapeUrlMetadata } from '../src/lib/scraper.ts';

interface ServerlessRequest {
  method?: string;
  query?: Record<string, unknown>;
  body?: unknown;
}

interface ServerlessResponse {
  status(code: number): ServerlessResponse;
  setHeader(name: string, value: string): void;
  json(payload: unknown): void;
}

/**
 * Vercel-compatible serverless function for `/api/scrape`.
 * Accepts GET `/api/scrape?url=...` or POST `/api/scrape` with `{ url }`.
 */
export default async function handler(
  req: ServerlessRequest,
  res: ServerlessResponse
): Promise<void> {
  res.setHeader('Cache-Control', 'no-store');

  if (req.method !== 'GET' && req.method !== 'POST') {
    res.status(405).json({ error: 'Method not allowed' });
    return;
  }

  let rawUrl = '';
  if (req.method === 'GET') {
    const q = req.query?.url;
    if (typeof q === 'string') {
      rawUrl = q;
    } else if (Array.isArray(q) && typeof q[0] === 'string') {
      rawUrl = q[0];
    }
  } else {
    const body =
      typeof req.body === 'string'
        ? (() => {
            try {
              return JSON.parse(req.body);
            } catch {
              return {};
            }
          })()
        : (req.body as Record<string, unknown> | undefined) ?? {};
    rawUrl = typeof body.url === 'string' ? body.url : '';
  }

  if (!rawUrl.trim()) {
    res.status(400).json({ error: 'Missing required "url" parameter.' });
    return;
  }

  try {
    const metadata = await scrapeUrlMetadata(rawUrl);
    res.status(200).json(metadata);
  } catch (err) {
    const message = err instanceof Error ? err.message : 'Failed to fetch URL metadata.';
    const status =
      message.includes('Invalid') ||
      message.includes('Malformed') ||
      message.includes('not allowed') ||
      message.includes('restricted')
        ? 400
        : 502;
    res.status(status).json({ error: message });
  }
}
