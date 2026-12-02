// Bug hunter Dec 2 (rule 80, Runway AI x Chris): the agency's e-sign notice from agreements@houseofmarketers.legal
// ("Completed: Runway × @thechriscordero — Influencer Agreement", Nov 20) was taken as another company because the deal's
// contact writes from natalie.brown@houseofmarketers.co.uk, so a duplicate deal BD-97 was opened at Signed with
// agreements@ as its Brand Email (BD-76 the same way on Nov 11 from "Please sign:"). sameDealParty compared the last two
// labels of the domain, which for a .co.uk address is just "co.uk": every .co.uk sender matched every .co.uk deal, and
// the same agency on another TLD never matched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { sameDealParty } from '../lib/briefs.js';

const runway = { brand: 'Runway AI', creator: 'Chris', threadId: '1a10b62317ed0bf2', brandEmail: 'natalie.brown@houseofmarketers.co.uk', threadCc: 'collab@chriscordero.net' };

test('the same agency signing from another TLD is the same deal party', () => {
  assert.equal(sameDealParty(runway, { threadId: 'other', from: 'House of Marketers <agreements@houseofmarketers.legal>' }), true);
  assert.equal(sameDealParty(runway, { threadId: 'other', from: 'payments@houseofmarketers.com' }), true);
});

test('a different company on a .co.uk domain is not the same deal party', () => {
  assert.equal(sameDealParty(runway, { threadId: 'other', from: 'someone@growmaxvalue.co.uk' }), false);
});

test('subdomains and other companies still behave as before', () => {
  const capcut = { threadId: 't1', brandEmail: 'alisa@globeinflu.com', threadCc: '' };
  assert.equal(sameDealParty(capcut, { threadId: 't2', from: 'mia@mail.globeinflu.com' }), true);
  assert.equal(sameDealParty(capcut, { threadId: 't2', from: 'x@growmaxvalue.com' }), false);
  // free mail is matched by the whole address, never by the provider
  const gm = { threadId: 't1', brandEmail: 'brand.person@gmail.com', threadCc: '' };
  assert.equal(sameDealParty(gm, { threadId: 't2', from: 'other.person@gmail.com' }), false);
  assert.equal(sameDealParty(gm, { threadId: 't2', from: 'brand.person@gmail.com' }), true);
});
