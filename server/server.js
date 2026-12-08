import 'dotenv/config';
import path from 'path';
import { fileURLToPath } from 'url';
import express from 'express';
import app, { getServerSupabase } from './app.js';
import { runAutoFollowupDispatch } from './sms.js';

const PORT = Number(process.env.PORT) || 4000;
const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);
const distPath = path.resolve(__dirname, '../dist');

// On paid hosting / VPS, serve the built Vite frontend from dist/ alongside /api
if (process.env.NODE_ENV === 'production') {
  app.use(express.static(distPath));
  app.get(/^(?!\/api).*/, (req, res) => {
    res.sendFile(path.join(distPath, 'index.html'));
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
