import 'dotenv/config';
import express from 'express';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';
import scrapeHandler from './api/scrape.ts';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const PORT = Number(process.env.PORT) || 3000;
const isProduction = process.env.NODE_ENV === 'production';

async function startServer() {
  const app = express();
  app.disable('x-powered-by');
  app.set('trust proxy', 1);
  app.use(express.json({ limit: '64kb' }));

  app.use((_req, res, next) => {
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=()');
    next();
  });

  app.use((err: unknown, _req: express.Request, res: express.Response, next: express.NextFunction) => {
    if (err instanceof SyntaxError && 'body' in err) {
      res.status(400).json({ error: 'Invalid JSON request body.' });
      return;
    }
    next(err);
  });

  app.get('/api/health', (_req, res) => {
    res.setHeader('Cache-Control', 'no-store');
    res.json({ ok: true });
  });

  // Exposes only public Supabase URL and anon/publishable key; service role keys are never returned.
  app.get('/api/config', (_req, res) => {
    const clean = (v?: string) => (v || '').trim().replace(/^["']|["']$/g, '');
    const urlCandidates = [
      clean(process.env.VITE_SUPABASE_URL),
      clean(process.env.SUPABASE_URL),
      clean(process.env.NEXT_PUBLIC_SUPABASE_URL),
    ].filter(Boolean);

    const keyCandidates = [
      clean(process.env.VITE_SUPABASE_ANON_KEY),
      clean(process.env.SUPABASE_ANON_KEY),
      clean(process.env.VITE_SUPABASE_PUBLISHABLE_KEY),
      clean(process.env.SUPABASE_PUBLISHABLE_KEY),
    ].filter(Boolean);

    const isHttpUrl = (val: string) => /^https?:\/\/[^\s/$.?#].[^\s]*$/i.test(val);
    const validUrl = urlCandidates.find(isHttpUrl) || '';
    const supabaseAnonKey = keyCandidates[0] || '';

    let configError: string | null = null;
    if (!validUrl && urlCandidates.length > 0) {
      const looksLikeKey = /^(sb_|eyJ)/i.test(urlCandidates[0]);
      configError = looksLikeKey
        ? 'Your Supabase URL secret appears to contain a publishable/anon key instead of your Project URL. Update VITE_SUPABASE_URL (or SUPABASE_URL) to https://<project-ref>.supabase.co.'
        : 'Your Supabase URL secret must be a valid https:// Project URL (for example, https://<project-ref>.supabase.co).';
    }

    res.setHeader('Cache-Control', 'no-store');
    res.json({
      supabaseUrl: validUrl,
      supabaseAnonKey,
      configError,
    });
  });

  app.all('/api/scrape', async (req, res) => {
    await scrapeHandler(req, res);
  });

  if (!isProduction) {
    const { createServer: createViteServer } = await import('vite');
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: 'spa',
    });
    app.use(vite.middlewares);
  } else {
    const distDir = path.resolve(__dirname, 'dist');
    app.use(
      '/assets',
      express.static(path.join(distDir, 'assets'), {
        maxAge: '1y',
        immutable: true,
      })
    );
    app.use(express.static(distDir, { maxAge: '1h' }));
    app.get('*', (_req, res) => {
      const indexHtml = path.join(distDir, 'index.html');
      if (fs.existsSync(indexHtml)) {
        res.setHeader('Cache-Control', 'no-cache');
        res.sendFile(indexHtml);
      } else {
        res.status(404).send('Build output not found.');
      }
    });
  }

  const server = app.listen(PORT, '0.0.0.0', () => {
    console.log(`Strato server listening on http://0.0.0.0:${PORT}`);
  });

  const shutdown = () => {
    server.close(() => {
      process.exit(0);
    });
  };
  process.on('SIGINT', shutdown);
  process.on('SIGTERM', shutdown);
}

startServer().catch((err) => {
  console.error('Failed to start server:', err);
  process.exit(1);
});
