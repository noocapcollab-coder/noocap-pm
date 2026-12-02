// Bug hunter, Dec 2: Tripo 3D x Lindsay, Dec 1. A "Billing details" email carrying the ad code and asking Rajeshwari for
// the company's billing details went out at 19:08 UTC, but the send path never stamped the deal's Billing Request Sent.
// Nine minutes later the heartbeat's Invoices step saw no billing ask on the approved video and sent the fixed
// billing_on_approval reply ("Thanks for approving the video ... could you please send over your company's billing
// details"), a second ask for the same details in the same thread (rule 11, lesson "Do not send unneeded reply emails").
// Any email that asks for billing details now stamps Billing Request Sent when it is sent.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { asksBillingDetails, billingAskStamp } from '../lib/outbox.js';

const tripo = "Hi Rajeshwari,\n\nSorry for the wait. Here is the ad code for Lindsay's Tripo 3D video:\n\nQ9jT...\n\nCould you also please send over your company's billing details (registered company name, billing email, full address, and VAT or tax ID if you have one)? That way we can raise the invoice for this collaboration.\n\nBest,\nLindsay's Team";

test('an email asking for billing details is recognised, whatever its Kind', () => {
  assert.ok(asksBillingDetails(tripo));
  assert.ok(asksBillingDetails('Could you share the billing details for it, including the registered company name, the billing email and a tax ID?'));
  assert.ok(!asksBillingDetails('Please find the invoice for $2,000 attached. You can pay here: https://pay'));
  assert.ok(!asksBillingDetails('Thanks for sending your billing details, the invoice is attached.'));
});

test('sending a billing ask stamps Billing Request Sent once a day (Tripo 3D x Lindsay, Dec 1)', () => {
  assert.equal(billingAskStamp({ kind: 'Billing details', body: tripo, requested: '', today: '2026-12-02' }), '2026-12-02');
  assert.equal(billingAskStamp({ kind: 'Posted links', body: tripo, requested: '2026-11-20', today: '2026-12-02' }), '2026-12-02');
  assert.equal(billingAskStamp({ kind: 'Billing details', body: tripo, requested: '2026-12-02', today: '2026-12-02' }), null);
  assert.equal(billingAskStamp({ kind: 'Invoice', body: tripo, requested: '', today: '2026-12-02' }), null);
  assert.equal(billingAskStamp({ kind: 'Follow-up', body: 'Have you had a chance to review the cut?', requested: '', today: '2026-12-02' }), null);
});
