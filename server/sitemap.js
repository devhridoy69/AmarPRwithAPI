// Dynamic sitemap: homepage + every admin-managed landing doctor's slug
// profile URL, generated from the sys_landing_doctors cloud row so new
// doctors appear in Google without a code edit / redeploy. Falls back to
// the static list (homepage + current live doctor) if the DB is
// unavailable, so /sitemap.xml never 500s for crawlers.
//
// The slug algorithm below duplicates src/data/landingDoctors.js
// (doctorShortCode/slugifyDoctorName/doctorProfileSlug) and the plain
// scripts in public/landing/ — keep all copies in sync.

const SITE = 'https://www.amarprescription.top';

export function doctorShortCode(id) {
  let h = 0x811c9dc5;
  const s = String(id == null ? '' : id);
  for (let i = 0; i < s.length; i++) {
    h ^= s.charCodeAt(i);
    h = Math.imul(h, 0x01000193) >>> 0;
  }
  return h.toString(36).padStart(6, '0').slice(-6);
}

export function slugifyDoctorName(name) {
  return String(name || '')
    .normalize('NFKD')
    .replace(/[̀-ͯ]/g, '')
    .toLowerCase()
    .replace(/^\s*(?:dr|doctor)\.?\s+/, '')
    .replace(/[^a-z0-9]+/g, '-')
    .replace(/^-+|-+$/g, '');
}

export function doctorProfileSlug(doc) {
  const d = doc || {};
  const code = doctorShortCode(d.id || d.name || 'doctor');
  const nameSlug = slugifyDoctorName(d.name);
  return (nameSlug || 'doctor') + '-' + code;
}

function xmlEscape(s) {
  return String(s)
    .replace(/&/g, '&amp;')
    .replace(/</g, '&lt;')
    .replace(/>/g, '&gt;')
    .replace(/"/g, '&quot;');
}

// Static content pages (Bangla SEO guides under public/blog/).
// Their lastmod is the guides' real dateModified, not today: claiming
// every page changed daily teaches Google to ignore lastmod entirely.
// Bump this date when a guide's content actually changes.
export const BLOG_LASTMOD = '2026-12-23';
export const BLOG_PAGES = [
  '/blog',
  '/blog/digital-prescription-software-bangladesh',
  '/blog/online-serial-booking-doctor',
  '/blog/qr-prescription-pdf',
  '/blog/chamber-management-software',
  '/blog/offline-prescription-software-bangladesh'
];

export function buildSitemapXml(doctors, today) {
  const date = today || new Date().toISOString().slice(0, 10);
  const urls = [
    { loc: SITE + '/', lastmod: date, changefreq: 'daily', priority: '1.0' },
    ...BLOG_PAGES.map((path) => ({
      loc: SITE + path,
      lastmod: BLOG_LASTMOD,
      changefreq: 'weekly',
      priority: path === '/blog' ? '0.7' : '0.8'
    }))
  ];
  const seen = new Set();
  for (const doc of Array.isArray(doctors) ? doctors : []) {
    if (!doc || typeof doc !== 'object' || !doc.id) continue;
    const slug = doctorProfileSlug(doc);
    if (seen.has(slug)) continue;
    seen.add(slug);
    urls.push({
      loc: SITE + '/doctor/' + slug,
      lastmod: date,
      changefreq: 'weekly',
      priority: '0.8'
    });
  }
  const body = urls
    .map(
      (u) =>
        '  <url>\n' +
        '    <loc>' + xmlEscape(u.loc) + '</loc>\n' +
        '    <lastmod>' + u.lastmod + '</lastmod>\n' +
        '    <changefreq>' + u.changefreq + '</changefreq>\n' +
        '    <priority>' + u.priority + '</priority>\n' +
        '  </url>'
    )
    .join('\n');
  return '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<urlset xmlns="http://www.sitemaps.org/schemas/sitemap/0.9">\n' +
    body + '\n</urlset>\n';
}

// Static fallback if DB unavailable: homepage + the one currently-live
// doctor (same content as public/sitemap.xml).
export const FALLBACK_DOCTORS = [
  { id: 'doc_1796989106505', name: 'Dr. Ahmedur Rahman Shuvo' }
];

export function registerSitemapRoute(app, getServerSupabase) {
  app.get('/sitemap.xml', async (req, res) => {
    let doctors = FALLBACK_DOCTORS;
    try {
      const db = getServerSupabase();
      const { data, error } = await db
        .from('prescriptions')
        .select('full_data')
        .eq('id', 'sys_landing_doctors')
        .maybeSingle();
      if (!error && data?.full_data && Array.isArray(data.full_data.doctors)) {
        doctors = data.full_data.doctors;
      }
    } catch (e) {
      // DB down / env missing: serve fallback, never error to crawlers.
      console.warn('[sitemap] DB unavailable, serving fallback:', e?.message || e);
    }
    res.set('Content-Type', 'application/xml; charset=utf-8');
    res.set('Cache-Control', 'public, max-age=3600, s-maxage=86400, stale-while-revalidate=604800');
    return res.status(200).send(buildSitemapXml(doctors));
  });
}
