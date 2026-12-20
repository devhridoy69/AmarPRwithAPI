// Gzip compression for API JSON responses using Node built-in zlib —
// no new dependency. Vercel already brotli-compresses static files, so
// this middleware is mounted only on /api paths (never double-compresses
// static assets) and skips small responses where gzip overhead would
// cost more than it saves.

import zlib from 'node:zlib';

const THRESHOLD_BYTES = 1024;

export function gzipApiResponses(req, res, next) {
  const accept = String(req.headers['accept-encoding'] || '');
  if (!/\bgzip\b/.test(accept)) return next();

  const originalSend = res.send.bind(res);
  res.send = (body) => {
    const isBuffer = Buffer.isBuffer(body);
    const isString = typeof body === 'string';
    if (
      (!isBuffer && !isString) ||
      res.getHeader('Content-Encoding') ||
      res.statusCode === 204 ||
      res.statusCode === 304
    ) {
      return originalSend(body);
    }
    const buf = isBuffer ? body : Buffer.from(body);
    if (buf.length < THRESHOLD_BYTES) return originalSend(body);

    zlib.gzip(buf, (err, compressed) => {
      if (err || compressed.length >= buf.length) return originalSend(body);
      res.setHeader('Content-Encoding', 'gzip');
      res.setHeader('Vary', 'Accept-Encoding');
      res.removeHeader('Content-Length');
      return originalSend(compressed);
    });
    return res;
  };
  return next();
}
