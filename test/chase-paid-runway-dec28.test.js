import test from 'node:test';
import assert from 'node:assert/strict';
import { readInvoices, chasePaidInStripe } from '../lib/invoicing.js';
import { mergeTranscripts, chaseTakenBack } from '../lib/memory.js';
const deal = { creator: 'Chris', stripeInvoices: 'extra | in_7 | open | 3600' };
test('an invoice saved as open is checked like a sent one', () => assert.equal(readInvoices(deal.stripeInvoices)[0].status, 'sent'));
test('no chase once Stripe says paid, chase when open, unknown or by hand', async () => {
  assert.equal(await chasePaidInStripe(deal, async () => ({ status: 'paid' })), true);
  assert.equal(await chasePaidInStripe(deal, async () => ({ status: 'open' })), false);
  assert.equal(await chasePaidInStripe(deal, async () => { throw new Error('down'); }), false);
  assert.equal(await chasePaidInStripe({ creator: 'Duncan', stripeInvoices: '' }, async () => ({ status: 'paid' })), false);
  assert.equal(await chasePaidInStripe({ creator: 'Chris', stripeInvoices: 'upfront | in_1 | paid | 2000\nfinal | in_2 | sent | 1000' }, async (id) => ({ status: id === 'in_1' ? 'paid' : 'open' })), false);
});
const chase = "📨 2026-12-23 · us (NOOCAP) · Re: RUNWAY\nHi Pavinder,\n\nFollowing up on invoice INV-007 for $3,600. When can we expect the payment to land?";
const back = '📨 2026-12-23 · us (NOOCAP) · Re: RUNWAY\nHi Pavinder,\n\nPlease ignore my previous email.';
const chris = "📨 2026-12-16 · Chris's team · Re: RUNWAY\nHi Natalie,\n\nWe've recovered the payment from the previous collaboration, so there's no\nneed to worry about that.";
test("both bookings' emails are read together, in order, once each", () => {
  const t = mergeTranscripts([[chase, back], [chris, chase]]);
  assert.ok(t.indexOf('recovered') < t.indexOf('Following up'));
  assert.equal(t.split('Following up').length, 2);
});
test('a reminder is held when our side said paid or took the last one back', () => {
  assert.match(chaseTakenBack(mergeTranscripts([[chase], [chris]]), '2026-10-29'), /payment was received/);
  assert.match(chaseTakenBack(mergeTranscripts([[chase, back]]), '2026-10-29'), /took our last/);
  assert.equal(chaseTakenBack(chase, '2026-10-29'), '');
  assert.equal(chaseTakenBack("📨 2026-11-05 · us (NOOCAP) · Re: X\nWe received the first payment, thank you. The second is still open.", '2026-11-01'), '');
  assert.equal(chaseTakenBack("📨 2026-11-05 · us (NOOCAP) · Re: X\nWe haven't received the payment yet.", '2026-11-01'), '');
  assert.equal(chaseTakenBack(back.replace('12-23', '10-01') , '2026-10-29'), '');
});
