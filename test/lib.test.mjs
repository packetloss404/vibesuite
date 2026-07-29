/* Pure-function tests for server/lib.mjs. These are the easiest to write
 * and the most useful: lib.mjs is the year / URL helper that the scanners
 * depend on, and it's exactly the kind of "this quietly broke when the
 * calendar rolled" code that benefits from being pinned by tests. */

import { test } from 'node:test';
import { strict as assert } from 'node:assert';
import { currentYear, hasPastYear, mentionsYear, yearsIn } from '../server/lib.mjs';

test('currentYear returns the current year', () => {
  assert.equal(currentYear(), new Date().getFullYear());
});

test('mentionsYear matches a 4-digit year at a word boundary', () => {
  assert.equal(mentionsYear('May 22, 2026', 2026), true);
  assert.equal(mentionsYear('May 22, 2026', 2025), false);
  assert.equal(mentionsYear('2026 was great', 2026), true);
  /* Word boundary: '12026' should not match '2026'. */
  assert.equal(mentionsYear('id 12026', 2026), false);
  /* Handles empty / nullish input without throwing. */
  assert.equal(mentionsYear('', 2026), false);
  assert.equal(mentionsYear(null, 2026), false);
  assert.equal(mentionsYear(undefined, 2026), false);
});

test('hasPastYear is true when any 4-digit year is before the current year', () => {
  const year = new Date().getFullYear();
  assert.equal(hasPastYear(`from ${year - 1}`, year), true);
  assert.equal(hasPastYear(`in ${year}`, year), false);
  assert.equal(hasPastYear(`from ${year + 1}`, year), false);
  assert.equal(hasPastYear('no year here', year), false);
  /* Default to current year when not passed. */
  assert.equal(hasPastYear(`from ${year - 5}`), true);
});

test('hasPastYear handles multiple years — any one being in the past is enough', () => {
  const year = new Date().getFullYear();
  assert.equal(hasPastYear(`${year} and ${year - 1}`, year), true);
  assert.equal(hasPastYear(`${year} and ${year + 5}`, year), false);
});

test('yearsIn returns every 4-digit year mentioned', () => {
  assert.deepEqual(yearsIn('May 2026 and June 2027'), [2026, 2027]);
  assert.deepEqual(yearsIn('19th century stuff'), []);
  assert.deepEqual(yearsIn(''), []);
  assert.deepEqual(yearsIn(null), []);
  /* 19xx and 20xx both parse. */
  assert.deepEqual(yearsIn('1999 and 2099'), [1999, 2099]);
});

test('hasPastYear is the inverse of "future only" — used by scanners to drop stale events', () => {
  /* This is the bug the dynamic-year fix in workers/devpost.mjs and
   * workers/headless.mjs replaced the hardcoded mentionsYear(text, 2025)
   * with. Pin the contract here so the next time someone tweaks the
   * parser, the regression is loud. */
  const year = new Date().getFullYear();
  /* A 5-year-old event: should be dropped. */
  assert.equal(hasPastYear(`from ${year - 5}`, year), true);
  /* A 2-year-future event: should be kept. */
  assert.equal(hasPastYear(`from ${year + 2}`, year), false);
});
