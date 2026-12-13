// Bug hunter, Nov 30. PM LESSONS "When the brand says when it will come back, the follow-up waits for that" (rule 87,
// system check Nov 30) had no code guard: HubSpot x Duncan was chased at midnight New York time on the Monday Joe said
// feedback comes "early next week after Thanksgiving", Renoise x Chris was chased for the December brief Helen said
// comes "well before production", and AI Inspo x Duncan while Jessie asked us to wait for her platform confirmation.
// lib/brandclock.js reads the brand's newest email in the deal's conversation and the heartbeat skips the Follow-up
// until the brand's own time has run out.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { brandClock, latestBrandMessage, followupWaitsForBrand, OPEN_HOLD_DAYS } from '../lib/brandclock.js';

const convo = (brandDate, brandText) => [
  '📨 2026-11-20 · us (NOOCAP) · Re: HubSpot x Duncan\nHi Joe, here is the first cut: https://f.io/abc\n\nBest,\nDuncan\'s Team',
  `📨 ${brandDate} · brand (Joe <joe@hubspot.com>) · Re: HubSpot x Duncan\n${brandText}`,
].join('\n\n');

test('HubSpot x Duncan: "feedback early next week after Thanksgiving" holds the chase through that week', () => {
  const t = convo('2026-11-25', 'Thanks Duncan team! The team is out for Thanksgiving, we will share feedback early next week after Thanksgiving.\n\nOn Fri, Nov 20, 2026 at 10:00 Duncan wrote:\n> Here is the first cut, any feedback tomorrow?');
  assert.match(followupWaitsForBrand(t, '2026-11-30'), /next week/);
  assert.match(followupWaitsForBrand(t, '2026-12-04'), /no chase before 2026-12-07/);
  assert.equal(followupWaitsForBrand(t, '2026-12-07'), null);
});

test('Renoise x Chris: a final brief promised "well before production" is a go-ahead hold, capped', () => {
  const t = convo('2026-11-25', "Sharing the Black Friday creator brief for an overview. We'll send you the final brief well before production for December.");
  assert.ok(followupWaitsForBrand(t, '2026-11-30'));
  const c = brandClock("We'll send you the final brief well before production.", '2026-11-25');
  assert.equal(c.until, new Date(Date.parse('2026-11-25T00:00:00Z') + OPEN_HOLD_DAYS * 864e5).toISOString().slice(0, 10));
  assert.equal(followupWaitsForBrand(t, c.until), null);
});

test('AI Inspo x Duncan: "please wait for our platform confirmation" holds the chase', () => {
  const t = convo('2026-11-27', 'Hi team, please wait for our platform confirmation before filming, I will update you.');
  assert.match(followupWaitsForBrand(t, '2026-11-30'), /go-ahead/);
});

test('days, weekdays and dates the brand names set the clock', () => {
  assert.equal(brandClock('I will get back to you tomorrow with the notes.', '2026-11-25').until, '2026-11-27');
  assert.equal(brandClock('We will review it and reply within 3 business days.', '2026-11-25').until, '2026-12-01'); // Wed + 3 working days = Mon, chase Tue
  assert.equal(brandClock('We will share feedback by Friday.', '2026-11-24').until, '2026-11-28'); // Tue -> Fri, chase Sat
  assert.equal(brandClock('Our team will send the brief by December 3rd.', '2026-11-25').until, '2026-12-04');
  assert.equal(brandClock("We'll have an update this week.", '2026-11-25').until, '2026-11-30');
});

test('timing that is not the brand coming back to us sets no clock', () => {
  assert.equal(brandClock('Can you post it next week?', '2026-11-25'), null); // our deadline, not theirs
  assert.equal(brandClock('Could you share the cut next week?', '2026-11-25'), null);
  assert.equal(brandClock('Great, thanks! Looking forward to it.', '2026-11-25'), null);
  assert.equal(brandClock('The campaign runs next week.', '2026-11-25'), null);
});

test('an old promise that has run out never blocks the chase, and no brand email means no hold', () => {
  const t = convo('2026-11-02', 'We will share feedback next week.');
  assert.equal(followupWaitsForBrand(t, '2026-11-30'), null);
  assert.equal(followupWaitsForBrand('📨 2026-11-28 · us (NOOCAP) · x\nhello', '2026-11-30'), null);
});

test('the newest brand email is the one that counts', () => {
  const t = [convo('2026-11-20', 'We will share feedback next week.'), '📨 2026-11-28 · brand (Joe <joe@hubspot.com>) · Re: x\nThanks, noted!'].join('\n\n');
  assert.deepEqual(latestBrandMessage(t), { date: '2026-11-28', text: 'Thanks, noted!' });
  assert.equal(followupWaitsForBrand(t, '2026-11-30'), null);
});

test('the heartbeat checks the brand clock before drafting a Follow-up', () => {
  const src = readFileSync(new URL('../lib/heartbeat.js', import.meta.url), 'utf8');
  const i = src.indexOf("if (kind === 'Follow-up' && deal.id)");
  assert.ok(i > 0);
  assert.match(src.slice(i, i + 1500), /followupWaitsForBrand\(transcript\)[\s\S]*?return;/);
});

// Harsh, Dec 14: "we should have followed up since we shared the script". The hold only stands while nothing was sent since.
test('Renoise x Chris, Dec 11: "we\'ll send you the final version as soon as it\'s ready" holds the chase until we send something', () => {
  const t = "📨 2026-12-07 · brand (\"Helen\" <renoise@net.noxinfluencer.com>) · Re: [Renoise] Proposal\nHi Chris and team,\n\nThanks for checking in! The brief for the last week of December may still change, as we're updating it based on the latest product features and campaign plans. We'll send you the final version as soon as it's ready, and we can then agree on the content direction together before you start working on the script.\n\n📨 2026-12-08 · us (NOOCAP) · Re: [Renoise] Proposal\nAttached is the script draft for your review.";
  const held = t.split('\n\n📨 2026-12-08')[0];
  assert.match(followupWaitsForBrand(held, '2026-12-11'), /go-ahead or brief/);
  assert.equal(followupWaitsForBrand(held, '2026-12-21'), null);
  assert.equal(followupWaitsForBrand(t, '2026-12-11'), null); // the script went on Dec 8: it is chased
});
