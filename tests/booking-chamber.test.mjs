// Booking date options + multi-chamber normalization.
// Screenshot case (2026-12-16, Wednesday): chamber days Wed/Fri, booking
// was locked to today only. Patient must get today + next chamber day.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getChamberDateOptions,
  getNextChamberDate,
  normalizeChamberList,
} from '../src/lib/chamberSchedule.js';

// 2026-12-16 is a Wednesday (getDay 3). Chamber days Wed(3) + Fri(5).
const WED = new Date(2026, 11, 16, 19, 3);
const THU = new Date(2026, 11, 17, 10, 0);
const SAT = new Date(2026, 11, 19, 10, 0);

test('today is a chamber day: options are today + next chamber day', () => {
  const opts = getChamberDateOptions([3, 5], WED);
  assert.equal(opts.length, 2);
  assert.equal(opts[0].dateStr, '2026-12-16');
  assert.equal(opts[0].isToday, true);
  assert.equal(opts[0].labelBn, 'আজকের চেম্বার');
  assert.equal(opts[0].dayInfo.fullBn, 'বুধবার');
  assert.equal(opts[1].dateStr, '2026-12-18');
  assert.equal(opts[1].dayInfo.fullBn, 'শুক্রবার');
  assert.equal(opts[1].labelBn, 'পরবর্তী চেম্বার');
});

test('today is NOT a chamber day: next chamber day + the one after', () => {
  const opts = getChamberDateOptions([3, 5], THU);
  assert.deepEqual(opts.map((o) => o.dateStr), ['2026-12-18', '2026-12-23']);
  assert.equal(opts[0].isTomorrow, true);
  assert.equal(opts[0].labelBn, 'আগামীকালের চেম্বার');
  assert.equal(opts[1].labelBn, 'পরবর্তী চেম্বার');
});

test('single weekday chamber still yields two dates a week apart', () => {
  const opts = getChamberDateOptions([5], SAT);
  assert.deepEqual(opts.map((o) => o.dateStr), ['2026-12-25', '2027-01-01']);
});

test('daily chamber: today + tomorrow', () => {
  const opts = getChamberDateOptions([0, 1, 2, 3, 4, 5, 6], WED);
  assert.deepEqual(opts.map((o) => o.dateStr), ['2026-12-16', '2026-12-17']);
});

test('no visiting days -> no options (free date input fallback)', () => {
  assert.deepEqual(getChamberDateOptions([], WED), []);
  assert.deepEqual(getChamberDateOptions(null, WED), []);
  assert.equal(getNextChamberDate([], WED), null);
});

test('getNextChamberDate unchanged: first option', () => {
  assert.equal(getNextChamberDate([3, 5], WED).dateStr, '2026-12-16');
  assert.equal(getNextChamberDate([3, 5], THU).dateStr, '2026-12-18');
});

test('multi-chamber: each chamber filters dates by its own days', () => {
  const chambers = normalizeChamberList([
    { id: 'c1', chamberName: 'New Shafipur General Hospital', visitingDays: [3, 5], visitFee: '500' },
    { id: 'c2', chamber_name: 'Other Chamber', visiting_days: [6, 1], visit_fee: 700 },
  ]);
  assert.equal(chambers.length, 2);
  assert.equal(chambers[0].visitFee, '500');
  assert.equal(chambers[1].chamberName, 'Other Chamber');
  assert.equal(chambers[1].visitFee, '700');
  // Wednesday: chamber 1 offers today+Fri, chamber 2 offers Sat+Mon.
  assert.deepEqual(
    getChamberDateOptions(chambers[0].visitingDays, WED).map((o) => o.dateStr),
    ['2026-12-16', '2026-12-18']
  );
  assert.deepEqual(
    getChamberDateOptions(chambers[1].visitingDays, WED).map((o) => o.dateStr),
    ['2026-12-19', '2026-12-21']
  );
});

test('normalizeChamberList drops nameless/duplicate, fee defaults empty', () => {
  const chambers = normalizeChamberList([
    { id: 'a', chamberName: 'A' },
    { id: 'a', chamberName: 'A duplicate' },
    { chamberName: '' },
    null,
    'junk',
  ]);
  assert.equal(chambers.length, 1);
  assert.equal(chambers[0].visitFee, '');
  assert.deepEqual(chambers[0].visitingDays, []);
});
