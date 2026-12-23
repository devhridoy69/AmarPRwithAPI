import { test } from 'node:test';
import assert from 'node:assert/strict';
import { buildSitemapXml, doctorProfileSlug, FALLBACK_DOCTORS } from '../server/sitemap.js';

test('sitemap: homepage + doctor slug URLs', () => {
  const xml = buildSitemapXml(
    [
      { id: 'doc_1796989106505', name: 'Dr. Ahmedur Rahman Shuvo' },
      { id: 'doc_2', name: 'Dr. Ahmedur Rahman Shuvo' }
    ],
    '2026-12-12'
  );
  assert.match(xml, /<loc>https:\/\/www\.amarprescription\.top\/<\/loc>/);
  assert.match(xml, /\/doctor\/ahmedur-rahman-shuvo-8hntjw<\/loc>/);
  // Same name, different id -> different slug (no conflict).
  const slugs = [...xml.matchAll(/\/doctor\/([a-z0-9-]+)<\/loc>/g)].map((m) => m[1]);
  assert.equal(new Set(slugs).size, 2);
});

test('sitemap: fallback + empty/invalid doctors', () => {
  assert.match(buildSitemapXml(FALLBACK_DOCTORS), /ahmedur-rahman-shuvo-8hntjw/);
  const xml = buildSitemapXml([null, {}, { name: 'No Id' }]);
  // Homepage + blog index + 5 blog guides, no doctor URLs.
  assert.equal((xml.match(/<url>/g) || []).length, 7);
  assert.match(xml, /\/blog\/digital-prescription-software-bangladesh<\/loc>/);
  assert.match(xml, /\/blog\/online-serial-booking-doctor<\/loc>/);
  assert.match(xml, /\/blog\/qr-prescription-pdf<\/loc>/);
  assert.match(xml, /\/blog\/chamber-management-software<\/loc>/);
  assert.match(xml, /\/blog\/offline-prescription-software-bangladesh<\/loc>/);
});

test('slug: Bangla-only name fallback', () => {
  assert.match(doctorProfileSlug({ id: 'x1', name: 'ডা. শুভ' }), /^doctor-[a-z0-9]{6}$/);
});
