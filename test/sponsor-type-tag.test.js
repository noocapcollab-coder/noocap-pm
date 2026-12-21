import test from 'node:test';
import assert from 'node:assert/strict';
import { setSponsorType } from '../lib/briefs.js';

const ms = (...o) => ({ type: 'multi_select', multi_select: { options: o.map((name) => ({ name })) } });
const sel = (...o) => ({ type: 'select', select: { options: o.map((name) => ({ name })) } });

test('multi-select Type columns get SPONSOR (Duncan, Lindsay, Valeri: ZeroPulp x Duncan had no Type, Dec 22)', () => {
  const props = {};
  assert.equal(setSponsorType({ TYPE: ms('PERSONAL', 'SPONSOR', 'TRIALS') }, props), true);
  assert.deepEqual(props, { TYPE: { multi_select: [{ name: 'SPONSOR' }] } });
});

test('Chris: the files "Type" column is passed over for the "TYPE" select', () => {
  const props = {};
  setSponsorType({ Type: { type: 'files', files: {} }, TYPE: sel('PERSONAL', 'SPONSOR', 'REPOST') }, props);
  assert.deepEqual(props, { TYPE: { select: { name: 'SPONSOR' } } });
});

test('Brad: the "TYPE" select with SPONSOR wins over the "Type" multi-select of Ad/Sponsored', () => {
  const props = {};
  setSponsorType({ Type: ms('Ad', 'Sponsored', 'Value'), TYPE: sel('PERSONAL', 'SPONSOR') }, props);
  assert.deepEqual(props, { TYPE: { select: { name: 'SPONSOR' } } });
});

test('an existing card keeps its other tags', () => {
  const props = {};
  setSponsorType({ Type: ms('PERSONAL', 'SPONSOR', 'REPOST') }, props, { Type: { multi_select: [{ name: 'REPOST' }] } });
  assert.deepEqual(props, { Type: { multi_select: [{ name: 'REPOST' }, { name: 'SPONSOR' }] } });
});

test('a board with no sponsor option is left alone', () => {
  const props = {};
  assert.equal(setSponsorType({ Type: ms('PERSONAL', 'TRIALS') }, props), false);
  assert.deepEqual(props, {});
});
