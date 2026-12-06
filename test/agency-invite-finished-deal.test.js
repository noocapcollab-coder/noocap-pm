// Bug hunter Dec 6: an agency's invite to the brand's next campaign, in a finished deal's thread, opens its own deal even
// when the reader calls the agency 'other' and the email a brief (Luma AI x Lindsay, NJ Agency, December campaign).
import test from 'node:test';
import assert from 'node:assert/strict';
import * as I from '../lib/inbox.js';
import { readerStageFixes } from '../lib/testbank.js';

const text = "Hey Team Lindsay,\n\nHave a good new! We yesterday got an update from Luma team.\n\nLuma is interested in working with you for its December campaign with the following deliverables:\n\n * 1 dedicated Instagram Reel\n * 1 Instagram Story\n\nYour proposed budget was $1200.\n\nAdditionally, Luma is requesting 30 days of ad usage rights. Could you please confirm whether your previous $1200 budget already includes the 30-day ad rights?\n\nBest,\nUpendra Singh\nCampaign Head | NJ Agency";
const deal = { brand: 'Luma AI', creator: 'Lindsay', stage: 'Invoiced', threadId: '1a1f40f2dbcc1930' };
const email = { from: 'Upendra Singh <upendra@njagency.co>', threadId: '1a1f40f2dbcc1930', text };

test('an agency read as "other" still turns a next-campaign invite on an invoiced deal into its own inquiry', () => {
  const r = I.finishedDealInquiry(email, { event: 'brief', from_role: 'other' }, [deal]);
  assert.ok(r && r.invite, 'invite from an outside company is a new deal (rule 42, rule 60)');
  assert.equal(I.finishedDealInquiry(email, { event: 'brief', from_role: 'creator' }, [deal]), null);
  assert.equal(I.finishedDealInquiry({ ...email, from: 'noocapcollab@gmail.com' }, { event: 'brief', from_role: 'other' }, [deal]), null, 'our own address is never the brand');
});

test('the test bank judges the invite the way production handles it (not a brief on the old deal)', () => {
  const x = readerStageFixes({ event: 'brief', from_role: 'other', needs_reply: true }, deal, I, text, email);
  assert.equal(x.event, 'brand_reply');
  const live = readerStageFixes({ event: 'brief', from_role: 'brand' }, { ...deal, stage: 'Price Agreed' }, I, text, email);
  assert.equal(live.event, 'brief', 'a live deal keeps its brief');
});
