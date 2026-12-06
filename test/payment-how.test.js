import test from 'node:test';
import assert from 'node:assert/strict';
import { asksHowToPay } from '../lib/inbox.js';
import { TEMPLATE_KEYS } from '../lib/replytemplates.js';

// Harsh, Dec 6 (Polar x Valeri): "Let me know the best way to send over payment!" got no reply
test('a brand asking how to pay is recognised', () => {
  assert.ok(asksHowToPay('This is excellent and approved! Let me know the best way to send over payment!'));
  assert.ok(asksHowToPay('How would you like to be paid?'));
  assert.ok(asksHowToPay('Where should we send the payment?'));
  assert.ok(!asksHowToPay('Please send the invoice to finance@acme.com'));
  assert.ok(!asksHowToPay('Payment will be made within 7 days after publishing.'));
  assert.ok(TEMPLATE_KEYS.includes('payment_how_ack'));
});
