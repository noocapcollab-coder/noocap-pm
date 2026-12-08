import test from 'node:test';
import assert from 'node:assert/strict';
import { agreedRate } from '../lib/memory.js';

test('the agreed rate is read from the deal memory (Renoise x Chris, Dec 8)', () => {
  assert.equal(agreedRate('AGREED: Rate USD 1,000; deliverables one initial pilot Instagram Reel'), 1000);
  assert.equal(agreedRate('AGREED:<br />Rate: \\$1,300<br />Deliverables: 1x Instagram Reel'), 1300);
  assert.equal(agreedRate('AGREED: rate: \\$1,200; deliverables: 1 dedicated video'), 1200);
});

test('no rate when the memory has none, gives a range, or only mentions one later', () => {
  assert.equal(agreedRate('AGREED: 1 dedicated video. Rate, usage rights not specified.'), null);
  assert.equal(agreedRate('AGREED: Rate $1,000-$1,200 depending on usage'), null);
  assert.equal(agreedRate('AGREED: rate not known yet.<br />HISTORY: 2026-11-01 rate $900 offered'), null);
  assert.equal(agreedRate(''), null);
});
