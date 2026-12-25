// System check, Dec 25 night: CapCut x Brad BD-46. Alisa sent GLOBEINFLU's billing details after the video was live
// and Brad's PayPal invoice had gone on Dec 23. The hourly reply check drafted "We've updated the invoice for GLOBEINFLU
// TECHNOLOGY CO.,LIMITED and sent it over to Hyman" though nobody had re-issued anything (Brad invoices by hand).
// A reply that claims an invoice was re-issued is held like any other done-claim (rules 86, 125).
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { claimsSetupDone, checkDraft } from '../lib/outbox.js';

test('a claimed invoice re-issue is a done-claim', () => {
  const body = "Hi Alisa,\n\nThanks for providing the billing details. We've updated the invoice for GLOBEINFLU TECHNOLOGY CO.,LIMITED and sent it over to Hyman.\n\nBest,\nBrad's Team";
  assert.equal(claimsSetupDone(body), true);
  const { issues } = checkDraft({ body, creator: 'Brad' });
  assert.ok(issues.some((x) => /already set up/.test(x)), issues.join(' | '));
  for (const s of [
    'We have re-issued your invoice with the new company name.',
    'Brad has corrected the invoice.',
    'The invoice has been updated with your details.',
  ]) assert.equal(claimsSetupDone(s), true, s);
});

test('handing over or promising nothing about a re-issue is not a done-claim', () => {
  for (const s of [
    'Please find the invoice attached.',
    'Here is the updated invoice for INV-012.',
    'Once we have updated the invoice, we will send it here.',
    'Could you confirm the invoice should be billed to GLOBEINFLU?',
  ]) assert.equal(claimsSetupDone(s), false, s);
});
