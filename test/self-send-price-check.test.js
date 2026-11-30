// System check Nov 30 (Atoms x Lindsay): a self-sending Script email quoted a Skool price from another deal.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import * as O from '../lib/outbox.js';

const atoms = { brand: 'Atoms', creator: 'Lindsay', finalRate: 4000, memory: 'AGREED: Rate: 4000 USD. 2026-11-27 brand requested a Skool collaboration.' };
const bad = "Hi May,\n\nWe'd be happy to collaborate on Skool too. A Skool community post is a separate package priced at $2,500 on top of the video.\n\nBest,\nLindsay's Team";

test('a Script email with a price from another deal is caught', () => {
  const src = O.selfSendPriceSources({ kind: 'Script', context: 'Script cards: https://app.notion.com/p/Atoms-Lindsay', deal: atoms });
  assert.ok(src);
  assert.deepEqual(O.inventedAmounts(bad, src), ['$2,500']);
});
test('a price that is on the deal passes', () => {
  const src = O.selfSendPriceSources({ kind: 'Follow-up', deal: atoms });
  assert.deepEqual(O.inventedAmounts('The agreed $4,000 covers the video.', src), []);
});
test('invoices, chases and lead drafts are not checked this way', () => {
  assert.equal(O.selfSendPriceSources({ kind: 'Invoice', deal: atoms }), undefined);
  assert.equal(O.selfSendPriceSources({ kind: 'Payment chase', deal: atoms }), undefined);
  assert.equal(O.selfSendPriceSources({ kind: 'Script', deal: atoms, leadId: 'x' }), undefined);
  assert.equal(O.selfSendPriceSources({ kind: 'Script' }), undefined);
});
