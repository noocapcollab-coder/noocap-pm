// Harsh, Dec 31: 25% on Brad's brand deals, starting with Bluehost (his January 2027 board month). Older deals stay at 0.
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import { monthOfLabel, cutRule, cutPctFor } from '../lib/cut.js';

const brad = cutRule({ 'Cut Percent': 25, 'Cut From': '2027-01-01' });

test('Bluehost x Brad: $700 gives $175', () => {
  assert.equal(700 * cutPctFor(brad, { label: 'JANUARY 2027', dates: ['2027-01-04'] }) / 100, 175);
});
test('older Brad deals carry no cut, even when the money lands in January', () => {
  assert.equal(cutPctFor(brad, { dates: ['2026-10-28'] }), 0);
  assert.equal(cutPctFor(brad, { label: 'DECEMBER 2026', dates: ['2027-01-02'] }), 0);
  assert.equal(cutPctFor(brad, { dates: ['', '2026-12-17', '2027-01-15'] }), 0);
});
test('a deal with no date is not counted until it has one', () => {
  assert.equal(cutPctFor(brad, { label: '', dates: ['', null] }), 0);
  assert.equal(cutPctFor(cutRule({ 'Cut Percent': 20 }), { dates: [] }), 20);
});
test('creators with no start date are unchanged, no row means no cut', () => {
  const duncan = cutRule({ 'Cut Percent': 20 });
  assert.equal(cutPctFor(duncan, { label: 'JULY 2026', dates: ['2026-07-01'] }), 20);
  assert.equal(cutPctFor(undefined, { dates: ['2027-01-04'] }), 0);
});
test('month labels', () => {
  assert.equal(monthOfLabel('JANUARY 2027'), '2027-01');
  assert.equal(monthOfLabel('DEC 2026'), '2026-12');
  assert.equal(monthOfLabel('JULY - AUGUST'), '');
  assert.equal(monthOfLabel(''), '');
});
test('the Revenue page has creator tabs and never uses the flat % on one video', () => {
  const h = fs.readFileSync(new URL('../index.html', import.meta.url), 'utf8');
  assert.match(h, /id="rvTabs"/);
  assert.doesNotMatch(h, /amount[^\n]{0,20}\* rvPct\(/);
});
