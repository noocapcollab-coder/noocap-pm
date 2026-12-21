import test from 'node:test';
import assert from 'node:assert/strict';

// System check Dec 11 (CapCut x Chris, Dec 10): the $2,000 part was paid on Dec 5 with a screenshot and the $3,000
// final part was only a Stripe draft, yet the chase asked Mia for "INV-010 for $3,000 for the third video".
test('CapCut x Chris, Dec 10: a payment chase only asks for an open part that went out, never a draft or a paid one', async () => {
  const { chaseAmount } = await import('../lib/heartbeat.js');
  const capcut = {
    invoiceSent: '2026-11-30', invoiceAmount: 3000, finalRate: 3000,
    stripeInvoices: 'extra | in_1UhPpgAqFhh9uh7P1PRhB11P | sent | 2000<br />final | in_1UhQFbAqFhh9uh7PefHYVlJ4 | draft | 3000',
    memory: 'HISTORY:<br />2026-11-30 us: Sent revised invoice for $2000 covering two published videos.<br />2026-12-05 brand: Completed payment for two videos and shared new brief.<br />2026-12-11 brand: Stated payment is only for the two produced videos and sent further script revisions.',
  };
  // Harsh, Dec 22: a brand saying it paid is not money in the bank, so the open part is still chased
  assert.equal(chaseAmount(capcut), 2000);
  // without the payment line, only the sent $2,000 part is chased, never the $3,000 draft
  assert.equal(chaseAmount({ ...capcut, memory: '' }), 2000);
  // a draft-only deal has nothing to chase
  assert.equal(chaseAmount({ ...capcut, memory: '', stripeInvoices: 'final | in_x1 | draft | 3000' }), 0);
  // a plain unpaid invoice with no Stripe parts is chased for its amount as before
  assert.equal(chaseAmount({ invoiceSent: '2026-11-30', invoiceAmount: 1500, memory: '2026-12-02 brand: Said the payment will be made next week.' }), 1500);
  // a payment line from before this invoice does not close it
  assert.equal(chaseAmount({ invoiceSent: '2026-12-08', invoiceAmount: 3000, stripeInvoices: 'final | in_y | sent | 3000', memory: '2026-12-05 brand: Completed payment for two videos.' }), 3000);
});
