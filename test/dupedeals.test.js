import test from 'node:test';
import assert from 'node:assert/strict';
import { duplicatesToSettle } from '../lib/dupedeals.js';

const d = (o) => ({ id: o.num + '', brand: 'Topview AI', creator: 'Lindsay', stage: 'Approved', threadId: '', notes: '', paused: false, needsCheck: false, nextAction: '', status: 'Not started', stripe: '', linkedVideo: '', ...o });

test('Topview BD-95 (noted DUPLICATE of BD-94) is settled against BD-94', () => {
  const r = duplicatesToSettle([d({ num: 94, stage: 'Paid', threadId: 'a', stripe: 'final | in_1 | paid | 1500' }), d({ num: 95, threadId: 'b', paused: true, needsCheck: true, notes: 'DUPLICATE of BD-94 (same thread)' })]);
  assert.equal(r.length, 1);
  assert.equal(r[0].copy.num, 95);
  assert.equal(r[0].keeper.num, 94);
});

test('two deals on one thread: the one with less on it is the copy', () => {
  const r = duplicatesToSettle([d({ num: 10, stage: 'Inbound', threadId: 't' }), d({ num: 11, stage: 'Invoiced', threadId: 't', linkedVideo: 'x' })]);
  assert.deepEqual(r.map((x) => [x.copy.num, x.keeper.num]), [[10, 11]]);
});

test('different creators or brands on one thread are not duplicates, and a settled copy is left alone', () => {
  assert.equal(duplicatesToSettle([d({ num: 1, threadId: 't' }), d({ num: 2, threadId: 't', creator: 'Chris' })]).length, 0);
  assert.equal(duplicatesToSettle([d({ num: 1, threadId: 't' }), d({ num: 2, threadId: 't', brand: 'CapCut' })]).length, 0);
  assert.equal(duplicatesToSettle([d({ num: 94, stage: 'Paid' }), d({ num: 95, notes: 'DUPLICATE of BD-94', paused: true, status: 'Done', nextAction: 'Duplicate of BD-94 (Paid): nothing to do here' })]).length, 0);
});

test('a repeat-campaign deal in the old thread is its own deal, not a copy (Luma AI x Chris BD-107, Dec 26)', () => {
  const nov = d({ num: 65, brand: 'Luma AI', creator: 'Chris', stage: 'Paid', threadId: 't', stripe: 'extra | in_1 | paid | 1300', linkedVideo: 'v1' });
  const dec = d({ num: 107, brand: 'Luma AI', creator: 'Chris', stage: 'Invoiced', threadId: 't', stripe: 'extra | in_2 | sent | 1300', linkedVideo: 'v2',
    notes: 'Repeat campaign: new brief in the thread of the earlier Luma AI deal (https://x).' });
  assert.equal(duplicatesToSettle([nov, dec]).length, 0);
  const autoNoted = { ...dec, notes: `${dec.notes} DUPLICATE of BD-65 (same email thread, settled by the PM on 2026-12-24).` };
  assert.equal(duplicatesToSettle([nov, autoNoted]).length, 0);
  // a DUPLICATE note a person wrote still settles it
  assert.equal(duplicatesToSettle([nov, { ...dec, notes: `${dec.notes} DUPLICATE of BD-65` }]).length, 1);
});
