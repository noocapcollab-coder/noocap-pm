// Bug hunter Dec 11: luma-lindsay-contract-and-script-chase-dec7 was scored BROKEN at 16:16 UTC with a tool-access ask
// ("Could you please provide Luma AI access for noocaptools@gmail.com ...") for Upendra's Dec 7 email about the signed
// contract and the script. The writer read the live Luma AI wiki, rewritten at 15:56 after the script was approved, whose
// OPEN NOW said we were waiting for tool access. The bank blamed the newest lesson and switched off two good lessons.
// The bank's writer now gets the wiki without the DEALS and OPEN NOW status, which moves on after the case's email.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stableWiki } from '../lib/wiki.js';
import { writerDeal } from '../lib/testbank.js';

const luma = `WHO: Luma AI, an AI video tool, comes to us through NJ Agency.
CONTACTS: Upendra Singh (upendra@njagency.co), Campaign Head at NJ Agency.
DEALS: Lindsay, December campaign, 1 Reel + 1 Story, $1200, stage Script Approved, script approved Dec 11.
HOW THEY WORK: brief as Google Slides, script approval by email, tool access asked on noocaptools@gmail.com.
PAYMENT: Net 30 through the agency.
WATCH OUT: greet Team Lindsay threads as Lindsay's deal even on the shared thread.
OPEN NOW: waiting for Upendra to give access to Luma AI on noocaptools@gmail.com.
DECISIONS FROM HARSH (newest first, follow them):
- 2026-12-05: the agency thread greeting picks the deal`;

test('stableWiki drops the live DEALS and OPEN NOW status', () => {
  const s = stableWiki(luma);
  assert.doesNotMatch(s, /OPEN NOW|waiting for Upendra to give access/);
  assert.doesNotMatch(s, /DEALS:|stage Script Approved/);
});

test('stableWiki keeps how the brand works, WATCH OUT and Harsh decisions', () => {
  const s = stableWiki(luma);
  assert.match(s, /^WHO: Luma AI/);
  assert.match(s, /HOW THEY WORK: brief as Google Slides/);
  assert.match(s, /WATCH OUT: greet Team Lindsay/);
  assert.match(s, /DECISIONS FROM HARSH[\s\S]*greeting picks the deal/);
});

test('stableWiki of an empty page is empty', () => {
  assert.equal(stableWiki(''), '');
  assert.equal(stableWiki(undefined), '');
});

test('the test bank writer asks writeEmail for the stable wiki (luma-lindsay-contract-and-script-chase-dec7)', () => {
  const d = writerDeal({ email: { from: 'upendra@njagency.co', subject: 'Re: Potential Partnership with Luma AI', text: 'We are waiting to receive the signed contract from Lindsay.' }, deal: { brand: 'Luma AI', creator: 'Lindsay' } });
  assert.equal(d.stableWiki, true);
  assert.equal(d.brand, 'Luma AI');
  assert.match(d.memory, /waiting to receive the signed contract/);
});
