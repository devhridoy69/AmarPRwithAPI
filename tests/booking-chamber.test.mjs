// Booking date options + multi-chamber normalization.
// Screenshot case (2026-12-16, Wednesday): chamber days Wed/Fri, booking
// was locked to today only. Patient must get today + next chamber day.
import test from 'node:test';
import assert from 'node:assert/strict';
import {
  getChamberDateOptions,
  getNextChamberDate,
  normalizeChamberList,
  appendChamberParam,
  parseChamberIdParam,
  resolveInitialChamberId,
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

// --- Chamber time text: no invented "প্রতিদিন … (শুক্রবার বন্ধ)" ---
import { cleanVisitingHoursText, formatChamberDayTimeBn } from '../src/lib/chamberSchedule.js';

test('seeded default hours are dropped for a Wed/Fri chamber', () => {
  assert.equal(
    cleanVisitingHoursText('প্রতিদিন বিকাল ৫:০০ টা - রাত ৯:০০ টা (শুক্রবার বন্ধ)', [3, 5]),
    ''
  );
  assert.equal(
    cleanVisitingHoursText('Daily 5:00 PM - 9:00 PM (Friday Closed)', [3, 5]),
    ''
  );
  // No days known: unverifiable default is still not shown as real.
  assert.equal(
    cleanVisitingHoursText('প্রতিদিন বিকাল ৫:০০ টা - রাত ৯:০০ টা (শুক্রবার বন্ধ)', []),
    ''
  );
});

test('real chamber time is kept, প্রতিদিন and closed notes stripped', () => {
  assert.equal(cleanVisitingHoursText('বিকাল ৪:০০ – রাত ৮:০০', [3, 5]), 'বিকাল ৪:০০ – রাত ৮:০০');
  assert.equal(
    cleanVisitingHoursText('প্রতিদিন সন্ধ্যা ৬:০০ - রাত ১০:০০ (শুক্রবার বন্ধ)', [3, 5]),
    'সন্ধ্যা ৬:০০ - রাত ১০:০০'
  );
  // Sat–Thu doctor with the old default text: time part survives.
  assert.equal(
    cleanVisitingHoursText('প্রতিদিন বিকাল ৫:০০ টা - রাত ৯:০০ টা (শুক্রবার বন্ধ)', [6, 0, 1, 2, 3, 4]),
    'বিকাল ৫:০০ টা - রাত ৯:০০ টা'
  );
});

test('missing time stays missing; day label uses real day + time', () => {
  assert.equal(cleanVisitingHoursText('', [3, 5]), '');
  assert.equal(cleanVisitingHoursText(null, [3, 5]), '');
  assert.equal(formatChamberDayTimeBn('বিকাল ৫:০০ – রাত ৯:০০', [3, 5], 3), 'বুধবার, বিকাল ৫:০০ – রাত ৯:০০');
  assert.equal(formatChamberDayTimeBn('', [3, 5], 5), '');
});

// Per-chamber QR: ?book=<code>&chamber=<id> auto-selects that chamber.
test('chamber param appended to booking link; old link unchanged without it', () => {
  const main = 'https://www.amarprescription.top/?book=ahmedur-rahman-shu-70385';
  assert.equal(
    appendChamberParam(main, 'chamber_1700000000000'),
    main + '&chamber=chamber_1700000000000'
  );
  assert.equal(appendChamberParam(main, ''), main);
  assert.equal(appendChamberParam(main, null), main);
  assert.equal(appendChamberParam('', 'chamber_main'), '');
});

test('chamber param parsed from scanned link query', () => {
  assert.equal(parseChamberIdParam('?book=abc&chamber=chamber_main'), 'chamber_main');
  assert.equal(parseChamberIdParam('book=abc&chamber=chamber_123'), 'chamber_123');
  assert.equal(parseChamberIdParam('?book=abc'), '');
  assert.equal(parseChamberIdParam(''), '');
  assert.equal(parseChamberIdParam(null), '');
});

test('scanned chamber auto-selected; invalid id falls back to defaults', () => {
  const chambers = [
    { id: 'chamber_main', chamberName: 'Main' },
    { id: 'chamber_2', chamberName: 'Second' },
    { id: 'chamber_3', chamberName: 'Third' },
  ];
  // QR of second chamber wins over active/first defaults.
  assert.equal(resolveInitialChamberId(chambers, 'chamber_2', ['chamber_main']), 'chamber_2');
  // Unknown/deleted chamber in QR: existing default order applies.
  assert.equal(resolveInitialChamberId(chambers, 'chamber_gone', ['chamber_3']), 'chamber_3');
  assert.equal(resolveInitialChamberId(chambers, 'chamber_gone', []), 'chamber_main');
  // Old link (no chamber param): unchanged behavior.
  assert.equal(resolveInitialChamberId(chambers, '', ['chamber_3', 'chamber_2']), 'chamber_3');
  assert.equal(resolveInitialChamberId(chambers, null, [null, '']), 'chamber_main');
  assert.equal(resolveInitialChamberId([], 'chamber_2', []), '');
});
