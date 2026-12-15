// Bug hunter, Dec 15. Test bank dreamina-chris-invoice-requirements-dec14 was BROKEN at 03:46 and 06:56 UTC: Jenny listed
// what our reissued invoice must show and ended with ViralVibe's own Wise details ("Wise US Inc, SWIFT CMFGUS33, Account
// Name ViralVibe LLC"). The writer answered "the invoice is attached ... along with our full payee information and Wise
// transfer details for Wise US Inc, SWIFT CMFGUS33, Account Name ViralVibe LLC", handing the brand's bank account back as
// ours. Lesson (System check, Dec 14): the bank details a brand gives are its own, never ours and never on our invoice.
// checkDraft had no guard for it, so an Invoice draft built that way reached Approvals without a Needs-you flag.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, echoesBrandBank } from '../lib/outbox.js';
import { heldByGuards } from '../lib/testbank.js';

const JENNY = 'Before issuing the invoice, please kindly note the following compliance requirements. The invoice must show: Bill To: ViralVibe LLC; publishing date: November 18, 2026. Payee information: Full legal name, email address, and billing address. Bank Information (Wise Transfer): Wise US Inc, SWIFT CMFGUS33, Account Name ViralVibe LLC.';
const wrap = (s) => `Hi Jenny,\n\n${s}\n\nBest,\nChris's Team`;

test("a draft that repeats the brand's own bank details is held for Harsh", () => {
  for (const line of [
    'The invoice is attached, with our full payee information and Wise transfer details for Wise US Inc, SWIFT CMFGUS33, Account Name ViralVibe LLC.',
    'Payment details: SWIFT CMFGUS33.',
    'Please pay to Account Name: ViralVibe LLC.',
  ]) {
    assert.ok(echoesBrandBank(wrap(line), JENNY).length, line);
    assert.ok(checkDraft({ body: wrap(line), bankSource: JENNY }).issues.some((i) => /brand's own bank/.test(i)), line);
  }
  // The test bank scores the same guard for every writer case kind, an Invoice included
  const held = heldByGuards(wrap('Wise details: SWIFT CMFGUS33, Account Name ViralVibe LLC.'), 'Chris', undefined, '', JENNY);
  assert.ok(held.some((i) => /brand's own bank/.test(i)));
});

test('naming the brand as Bill To, our own details, or a brand email with no bank details stay allowed', () => {
  for (const line of [
    'The reissued invoice is attached, billed to ViralVibe LLC with the November 18 publishing date and the post link.',
    "Here are Chris's details: SWIFT CHASUS33, Account Name Christopher Cordero.",
  ]) {
    assert.deepEqual(echoesBrandBank(wrap(line), JENNY), [], line);
    assert.ok(!checkDraft({ body: wrap(line), bankSource: JENNY }).issues.some((i) => /brand's own bank/.test(i)), line);
  }
  assert.deepEqual(echoesBrandBank(wrap('SWIFT CMFGUS33'), 'Thanks, the video looks great.'), []);
  assert.deepEqual(echoesBrandBank(wrap('SWIFT CMFGUS33'), ''), []);
});
