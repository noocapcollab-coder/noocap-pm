import { test } from 'node:test';
import assert from 'node:assert/strict';
import { billingAckDue } from '../lib/inbox.js';
import { BUILT_IN } from '../lib/replytemplates.js';

const x = { billing_details: { company_name: 'Auremere Holdings, Inc' } };
const text = 'Here are our billing details for the invoice. Please send the invoice to this email address along with the live video link.';
// Atoms x Lindsay, Dec 16
test('billing details before the video is live get the fixed ack', () => {
  assert.equal(billingAckDue(x, { stage: 'Approved' }, text), true);
  assert.ok(BUILT_IN.find((t) => t.key === 'billing_details_ack'));
});
test('no ack once the video is live or the invoice went', () => {
  assert.equal(billingAckDue(x, { postedLinks: 'https://youtu.be/x' }, text), false);
  assert.equal(billingAckDue(x, { invoiceSent: '2026-12-16' }, text), false);
});
test('no ack when they ask something else or sent no billing', () => {
  assert.equal(billingAckDue({ ...x, needs_our_info: true, info_needed: 'the ad code' }, {}, text), false);
  assert.equal(billingAckDue({}, {}, text), false);
});
