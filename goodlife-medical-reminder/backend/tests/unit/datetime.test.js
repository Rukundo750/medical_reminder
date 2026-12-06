const test = require('node:test');
const assert = require('node:assert/strict');
const dt = require('../../utils/datetime');

test('combine joins date and time', () => {
  assert.equal(dt.combine('2026-12-05', '08:00'), '2026-12-05 08:00:00');
  assert.equal(dt.combine('2026-12-05', '20:30:15'), '2026-12-05 20:30:15');
});

test('addHours / addMinutes cross day and month boundaries', () => {
  assert.equal(dt.addHours('2026-12-31 23:00:00', 2), '2027-01-01 01:00:00');
  assert.equal(dt.addHours('2026-03-01 01:00:00', -24), '2026-02-28 01:00:00');
  assert.equal(dt.addMinutes('2026-12-05 00:05:00', -10), '2026-12-04 23:55:00');
});

test('addDays works on plain dates', () => {
  assert.equal(dt.addDays('2026-12-30', 3), '2027-01-02');
  assert.equal(dt.addDays('2028-03-01', -1), '2028-02-29'); // leap year
});

test('invalid dates are rejected', () => {
  assert.equal(dt.isValidDate('2026-02-30'), false);
  assert.equal(dt.isValidDate('2026-13-01'), false);
  assert.equal(dt.isValidDate('05/12/2026'), false);
  assert.equal(dt.isValidDate('2026-02-28'), true);
  assert.equal(dt.isValidDateTime('2026-12-05T25:00'), false);
  assert.equal(dt.isValidDateTime('2026-12-05T14:30'), true);
});

test('normalizeDateTime accepts browser datetime-local values', () => {
  assert.equal(dt.normalizeDateTime('2026-12-05T14:30'), '2026-12-05 14:30:00');
});

test('nowLocal returns the clinic-time format', () => {
  assert.match(dt.nowLocal(), /^\d{4}-\d{2}-\d{2} \d{2}:\d{2}:\d{2}$/);
  // A fixed instant renders in the configured zone, independent of the server's own zone.
  const fixed = new Date(Date.UTC(2026, 11, 5, 12, 0, 0));
  const local = dt.nowLocal(fixed);
  const offsetMin = (dt.parseNaive(local).getTime() - fixed.getTime()) / 60000;
  const sign = offsetMin >= 0 ? '+' : '-';
  const abs = Math.abs(offsetMin);
  const expected = `${sign}${String(Math.floor(abs / 60)).padStart(2, '0')}:${String(abs % 60).padStart(2, '0')}`;
  assert.equal(dt.utcOffset(fixed), expected);
});
