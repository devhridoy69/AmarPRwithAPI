// Doctor profile slug (/doctor/<name>-<shortid>) — src/data/landingDoctors.js
// The same algorithm is duplicated in public/landing/landing-doctors.js
// and public/landing/doctor.html; these tests pin the expected output.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import {
  doctorShortCode,
  slugifyDoctorName,
  doctorProfileSlug,
  doctorProfilePath,
} from '../src/data/landingDoctors.js';

test('Shuvo profile slug is name + stable short code', () => {
  const doc = { id: 'doc_1796989106505', name: 'Dr. Ahmedur Rahman Shuvo' };
  assert.equal(doctorProfileSlug(doc), 'ahmedur-rahman-shuvo-8hntjw');
  assert.equal(doctorProfilePath(doc), '/doctor/ahmedur-rahman-shuvo-8hntjw');
});

test('slug is stable for the same doctor', () => {
  const doc = { id: 'doc_1796989106505', name: 'Dr. Ahmedur Rahman Shuvo' };
  assert.equal(doctorProfileSlug(doc), doctorProfileSlug({ ...doc }));
  assert.equal(doctorShortCode(doc.id), doctorShortCode(doc.id));
});

test('same name, different id -> different slug (no conflict)', () => {
  const a = doctorProfileSlug({ id: 'doc_111', name: 'Dr. Ahmedur Rahman Shuvo' });
  const b = doctorProfileSlug({ id: 'doc_222', name: 'Dr. Ahmedur Rahman Shuvo' });
  assert.notEqual(a, b);
  assert.ok(a.startsWith('ahmedur-rahman-shuvo-'));
  assert.ok(b.startsWith('ahmedur-rahman-shuvo-'));
});

test('Dr. / Doctor prefix and punctuation are stripped', () => {
  assert.equal(slugifyDoctorName('Dr. Md. Shahjalal Sohag'), 'md-shahjalal-sohag');
  assert.equal(slugifyDoctorName('Doctor Fatima Wahida'), 'fatima-wahida');
  assert.equal(slugifyDoctorName('dr Kallol De'), 'kallol-de');
  assert.equal(slugifyDoctorName('Dr. A. B. Chowdhury (MBBS)'), 'a-b-chowdhury-mbbs');
});

test('Bangla-only name falls back to id-based slug', () => {
  const slug = doctorProfileSlug({ id: 'doc_1796989106505', name: 'ডা. আহমেদুর রহমান শুভ' });
  assert.equal(slug, 'doctor-8hntjw');
});

test('short code is always 6 base36 chars', () => {
  for (const id of ['doc-sohag', 'doc-fatima', 'doc-kallol', '', 'x', 'doc_9999999999999']) {
    assert.match(doctorShortCode(id), /^[a-z0-9]{6}$/);
  }
});
