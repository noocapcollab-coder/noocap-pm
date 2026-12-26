// Bug hunter, Dec 26 (12:40 IST run).
// The 06:59 UTC test bank run after 025d06f3 (a follow-up clock change in lib/brandclock.js) scored
// kooko-valeri-invoice-half-links-dec24 as "BROKEN by this change": the writer drafted "Hi Sophia, The invoice is
// attached." on a deal whose deliverables name Instagram, TikTok, YouTube and Facebook but which holds only the TikTok
// and YouTube links. Production never writes that email: draftsToEmail (bc0f9047) keeps a final invoice out of
// Approvals while platformChecks finds a platform link missing (rule 121). heartbeatSkip had no Invoice gate, so the
// bank scored a draft production never makes, and a false "broken by this change" tells the system check to undo a
// good commit. heartbeatSkip now mirrors draftsToEmail.
import test from 'node:test';
import assert from 'node:assert/strict';
import { heartbeatSkip } from '../lib/testbank.js';

const email = { from: 'creators@kooko.ai', text: 'Hi dear,\n\nWhen would you like to post the video?\n\nBill to\nCompany Name: WOODBOT PTE. LTD.\n\nBest,\nSophia' };
const deliverables = 'One short video posted as 1 Instagram Reel + 1 TikTok + 1 YouTube Short + 1 Facebook post';
const two = 'https://www.tiktok.com/@valeridoesai/video/7722469106150034727\nhttps://www.youtube.com/watch?v=0HuGzq-hLuQ';
const all = `${two}\nhttps://www.instagram.com/reel/abc/\nhttps://www.facebook.com/reel/1`;

test('heartbeatSkip: no final invoice email while a platform the deliverables name has no link (draftsToEmail)', () => {
  const c = { email, deal: { brand: 'KooKo AI', creator: 'Valeri', stage: 'Posted', deliverables, postedLinks: two }, expect: { kind: 'Invoice' } };
  assert.match(heartbeatSkip(c), /no invoice email.*Instagram.*Facebook/);
});

test('heartbeatSkip: the invoice email is written once every platform link is on the deal', () => {
  const c = { email, deal: { brand: 'KooKo AI', creator: 'Valeri', stage: 'Posted', deliverables, postedLinks: all }, expect: { kind: 'Invoice' } };
  assert.equal(heartbeatSkip(c), '');
});

test('heartbeatSkip: a deposit invoice is not held for posted links, like draftsToEmail', () => {
  const c = { email, deal: { brand: 'KooKo AI', creator: 'Valeri', deliverables, postedLinks: '', part: 'deposit' }, expect: { kind: 'Invoice' } };
  assert.equal(heartbeatSkip(c), '');
});
