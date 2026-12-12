// HubSpot x Duncan, Dec 10 and Dec 11 (morning check Dec 12, rule 2): Piers wrote last, the cut nudge greeted Joe.
import test from 'node:test';
import assert from 'node:assert/strict';
import { followUpToLastWriter } from '../lib/outbox.js';

const convo = [
  '📨 2026-12-04 · brand ("Joe Stratton" <joe@redthread.co>) · Re: Brand Campaign Enquiry\nHi guys, could we use the webinar link as the CTA?',
  '📨 2026-12-04 · us (NOOCAP) · Re: Brand Campaign Enquiry\nHi Joe, Here\'s the first draft.',
  '📨 2026-12-07 · brand ("Piers Moore" <piers@redthread.co>) · Re: Brand Campaign Enquiry\nHey guys. I think it\'s brilliant. I hope to get approval for you today!',
  '📨 2026-12-07 · us (NOOCAP) · Re: Brand Campaign Enquiry\nHi Piers, thanks.',
].join('\n\n');

test('the nudge goes to the brand person who wrote last', () => {
  const r = followUpToLastWriter('Hi Joe,<br /><br />Just a gentle nudge on the first draft.<br /><br />Best,<br />Duncan\'s Team', convo);
  assert.equal(r.to, 'piers@redthread.co');
  assert.match(r.body, /^Hi Piers,/);
});

test('a last email about money or the same person changes nothing', () => {
  const money = convo + '\n\n📨 2026-12-08 · brand ("Jun Park" <jun@redthread.co>) · Re: Brand Campaign Enquiry\nPlease send the invoice to finance.';
  assert.equal(followUpToLastWriter('Hi Joe,<br />nudge', money), null);
  assert.equal(followUpToLastWriter('Hi Piers,<br />nudge', convo), null);
  assert.equal(followUpToLastWriter('Hi there,<br />nudge', convo), null);
});
