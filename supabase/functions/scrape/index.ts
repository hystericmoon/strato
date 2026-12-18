import { createClient } from '@supabase/supabase-js';
import { corsHeaders, jsonResponse } from '../_shared/cors.ts';
import { ScrapeError, scrapeUrl } from '../_shared/scrape.ts';

// Best-effort per-user token bucket. State lives in this isolate's memory, so it
// resets on cold start and is not shared between isolates.
const RATE_PER_MIN = 30;
const buckets = new Map<string, { tokens: number; ts: number }>();

function allow(userId: string, now = Date.now()): boolean {
  if (buckets.size > 10_000) buckets.clear();
  const b = buckets.get(userId) ?? { tokens: RATE_PER_MIN, ts: now };
  b.tokens = Math.min(RATE_PER_MIN, b.tokens + ((now - b.ts) / 60_000) * RATE_PER_MIN);
  b.ts = now;
  if (b.tokens < 1) {
    buckets.set(userId, b);
    return false;
  }
  b.tokens -= 1;
  buckets.set(userId, b);
  return true;
}

Deno.serve(async (req) => {
  if (req.method === 'OPTIONS') return new Response(null, { status: 204, headers: corsHeaders });
  if (req.method !== 'POST') return jsonResponse(405, { error: 'Method not allowed' });

  const match = /^Bearer\s+(.+)$/i.exec(req.headers.get('Authorization') ?? '');
  if (!match) return jsonResponse(401, { error: 'Unauthorized' });
  const token = match[1];

  // verify_jwt already checked the signature at the gateway; confirm the user still exists.
  const supabase = createClient(Deno.env.get('SUPABASE_URL')!, Deno.env.get('SUPABASE_ANON_KEY')!, {
    auth: { persistSession: false, autoRefreshToken: false },
  });
  const { data, error } = await supabase.auth.getUser(token);
  if (error || !data.user) return jsonResponse(401, { error: 'Unauthorized' });

  if (!allow(data.user.id)) return jsonResponse(429, { error: 'Too many requests' });

  let url: unknown;
  try {
    url = (await req.json())?.url;
  } catch {
    return jsonResponse(400, { error: 'Invalid JSON body.' });
  }
  if (typeof url !== 'string' || !url.trim()) {
    return jsonResponse(400, { error: 'Missing "url".' });
  }

  try {
    return jsonResponse(200, await scrapeUrl(url));
  } catch (e) {
    if (e instanceof ScrapeError) return jsonResponse(e.status, { error: e.message });
    return jsonResponse(502, { error: 'The page could not be fetched.' });
  }
});
