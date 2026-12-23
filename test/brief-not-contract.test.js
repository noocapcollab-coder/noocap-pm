import { test } from 'node:test';
import assert from 'node:assert/strict';
import { contractIn } from '../lib/inbox.js';
import { looksLikeContract } from '../lib/contracts.js';

const pdf = (filename) => ({ filename, mimeType: 'application/pdf', data: 'JVBERi0=' });
// Vmake AI x Lindsay, Dec 11
test('a brief + guide email is no contract', () => {
  const email = { text: 'Hi Lindsay, So sorry for the late brief! Here is the Brief and promo code guideline. I have attached and Please take a look! Could you send me the script by tomorrow?', attachments: [pdf('Vmake-Labs-Christmas-Affiliate-Guide.pdf'), pdf('Christmas_Marketing_Brief_en.pdf')] };
  const c = contractIn(email);
  assert.ok(!c || (!c.files?.length && !c.links?.length && !c.docLinks?.length && !(c.unnamed || []).length));
});
test('a guide PDF with terms and conditions does not read as a contract', () => {
  assert.equal(looksLikeContract('', 'Apply for the Christmas affiliate campaign. Terms and conditions apply.'), false);
  assert.equal(looksLikeContract('', 'This Agreement is made between the parties'), true);
});
test('a real contract email still counts', () => {
  const email = { text: 'Please find the agreement attached for signing.', attachments: [pdf('Collaboration.pdf')] };
  assert.ok(contractIn(email));
  assert.ok(contractIn({ text: 'Here is the brief and the contract', attachments: [pdf('Influencer Agreement.pdf')] }));
});
// ZeroPulp x Duncan, Dec 22 (morning check Dec 23): a brief PDF with "contracts run through Upfluence" is no contract
test('a brief-named PDF whose email says the contract runs through a platform is no contract', () => {
  const email = { text: 'Hi team, attached is the official creative brief. As noted, contracts, approvals and payments all run through Upfluence. Looking forward to it!', attachments: [pdf('ZeroPulp.ai_creator_brief.pdf')] };
  assert.equal(contractIn(email), null);
});
