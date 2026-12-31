// Luma AI x Lindsay BD-106 (Dec 29-31): "Never a duplicate of BD-92" in the note was read as "duplicate of BD-92", so the
// December deal ($1,200, INV-013, due Jan 21) stayed paused and out of the money. Harsh, Dec 31: fix it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { duplicateOf, saysDuplicate } from '../lib/dupnote.js';
import { duplicatesToSettle } from '../lib/dupedeals.js';
import { isDuplicateDeal } from '../lib/revenue.js';
import { threadDeal } from '../lib/inbox.js';

const NOTE = 'Repeat campaign: the December Luma campaign on the same thread as BD-92 (November). Never a duplicate of BD-92 (rules 54, 111).';
const d = (o) => ({ id: String(o.num), brand: 'Luma AI', creator: 'Lindsay', stage: 'Invoiced', threadId: 't', notes: '', paused: false, needsCheck: false, nextAction: '', status: 'In progress', stripe: '', linkedVideo: '', ...o });

test('a note that denies being a duplicate is not a duplicate note, a real one still is', () => {
  for (const t of [NOTE, 'This is not a duplicate of BD-92.', "It isn't a copy of BD-92", 'No longer a duplicate deal']) { assert.equal(duplicateOf(t), null, t); assert.equal(saysDuplicate(t), false, t); }
  assert.equal(duplicateOf('DUPLICATE of BD-94 (same thread)'), 94);
  assert.equal(duplicateOf('Never a duplicate of BD-92. System check: DUPLICATE of BD-87.'), 87);
  assert.equal(saysDuplicate('DUPLICATE deal, see the other one'), true);
});

test('the sweep, Agency HQ and the thread match all leave BD-106 alone', () => {
  const nov = d({ num: 92, stage: 'Paid', stripe: 'final | in_1 | paid | 1200' });
  const dec = d({ num: 106, stripe: 'final | in_2 | sent | 1200', notes: NOTE });
  assert.equal(duplicatesToSettle([nov, dec]).length, 0);
  assert.equal(isDuplicateDeal({ Notes: NOTE }), false);
  assert.equal(isDuplicateDeal({ Notes: 'DUPLICATE of BD-94 (same thread)' }), true);
  assert.equal(threadDeal([nov, dec], { threadId: 't', text: 'The payment for the invoice has been sent.' })?.num, 106);
});

test("the sweep's own guess is dropped when the deal holds its own invoice; a note a person wrote still counts", () => {
  const oct = d({ num: 5, brand: 'Dreamina', creator: 'Chris', stage: 'Paid' });
  const dec = d({ num: 70, brand: 'Dreamina', creator: 'Chris', stripe: 'extra | in_9 | sent | 1500', notes: 'New campaign. DUPLICATE of BD-5 (same email thread, settled by the PM on 2026-12-24).' });
  assert.equal(duplicatesToSettle([oct, dec]).length, 0);
  assert.equal(duplicatesToSettle([oct, { ...dec, notes: 'DUPLICATE of BD-5' }]).length, 1);
});
