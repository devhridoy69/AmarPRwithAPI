import 'dotenv/config';
import fs from 'fs';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import app, { getServerSupabase } from './app.js';
import { runAutoFollowupDispatch } from './sms.js';

const PORT = Number(process.env.PORT) || 4000;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distPath = path.resolve(__dirname, '../dist');

// On paid hosting / VPS / cPanel, serve the built Vite frontend from dist/
// alongside /api. Routing mirrors vercel.json exactly, so the site behaves
// the same off Vercel: / = landing, /doctor/* = doctor profile,
// /blog/* = guide pages, /login = doctor app, /sitemap.xml = dynamic
// sitemap (registered in app.js, matched before the static handler below).
// Vercel never runs this file (it uses api/index.js), so live behaviour
// there is unchanged.
if (process.env.NODE_ENV === 'production') {
  // Same security headers Vercel adds via vercel.json.
  app.use((req, res, next) => {
    res.setHeader(
      'Content-Security-Policy',
      "default-src 'self'; script-src 'self' 'unsafe-inline'; style-src 'self' 'unsafe-inline' https://fonts.googleapis.com; font-src 'self' https://fonts.gstatic.com; img-src 'self' data: blob: https:; connect-src 'self' https://*.supabase.co; frame-ancestors 'none'; form-action 'self'; base-uri 'self'; object-src 'none'"
    );
    res.setHeader('X-Frame-Options', 'DENY');
    res.setHeader('X-Content-Type-Options', 'nosniff');
    res.setHeader('Referrer-Policy', 'strict-origin-when-cross-origin');
    res.setHeader('Permissions-Policy', 'camera=(), microphone=(), geolocation=(), payment=()');
    res.setHeader('Strict-Transport-Security', 'max-age=63072000; includeSubDomains; preload');
    next();
  });

  const sendDist = (res, rel) => {
    // HTML shells must never be cached stale (new deploys change asset
    // hashes); hashed assets below get the long cache instead.
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(path.join(distPath, rel));
  };

  // Blog slugs known at startup: no existsSync disk check per request.
  let blogSlugs = null;
  try {
    blogSlugs = new Set(
      fs.readdirSync(path.join(distPath, 'blog'))
        .filter((f) => f.endsWith('.html'))
        .map((f) => f.slice(0, -'.html'.length))
    );
  } catch {
    blogSlugs = null; // fall back to per-request check below
  }

  app.get('/', (req, res) => sendDist(res, 'landing/index.html'));
  app.get(/^\/doctor(\/.*)?$/, (req, res) => sendDist(res, 'landing/doctor.html'));
  app.get('/blog', (req, res) => sendDist(res, 'blog/index.html'));
  app.get('/blog/:slug', (req, res, next) => {
    if (!/^[a-z0-9-]+$/.test(req.params.slug)) return next();
    if (blogSlugs && !blogSlugs.has(req.params.slug)) {
      return res.status(404).send('Not found');
    }
    const file = path.join(distPath, 'blog', `${req.params.slug}.html`);
    if (!blogSlugs && !fs.existsSync(file)) return res.status(404).send('Not found');
    res.setHeader('Cache-Control', 'no-cache');
    return res.sendFile(file);
  });
  app.get(/^\/login(\/.*)?$/, (req, res) => sendDist(res, 'index.html'));

  // Real files (assets, images, robots.txt, manifest, landing/blog files).
  // index:false so / is the landing page above, never the app shell.
  // Cache mirrors vercel.json: hashed /assets 1 year immutable, images
  // 30 days, everything else (html/txt/json) revalidate.
  app.use(
    express.static(distPath, {
      index: false,
      setHeaders: (res, filePath) => {
        const rel = path.relative(distPath, filePath).split(path.sep).join('/');
        if (rel.startsWith('assets/')) {
          res.setHeader('Cache-Control', 'public, max-age=31536000, immutable');
        } else if (/\.(png|jpe?g|webp|svg|ico|gif)$/i.test(rel)) {
          res.setHeader('Cache-Control', 'public, max-age=2592000');
        } else {
          res.setHeader('Cache-Control', 'no-cache');
        }
      }
    })
  );

  app.get(/^(?!\/api).*/, (req, res) => {
    // A missing file (with extension) is a real 404, not the app shell.
    if (path.extname(req.path)) return res.status(404).send('Not found');
    return sendDist(res, 'index.html');
  });
}

app.listen(PORT, () => {
  console.log(`[Amar Prescription API] Running on http://localhost:${PORT}`);
  if (!process.env.VERCEL) {
    // Periodic auto follow-up SMS scheduler for standalone/cPanel/VPS Node hosting (every 10 minutes)
    setInterval(() => {
      runAutoFollowupDispatch(getServerSupabase).catch(() => {});
    }, 10 * 60 * 1000);
  }
});
