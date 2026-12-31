// Bug hunter Dec 31 night. Two guards:
// 1. Rule 135 (Luma AI x Lindsay BD-106, Dec 31): Upendra pitched NJ Agency's Creator Referral Program and the hourly
//    reply check drafted "we're fully focused on our current content projects, so we'll pass". The lesson had no code guard.
// 2. Rule 76 near-copy half: the Dec 31 afternoon check's freshFollowupBody (1b36c9f1) was committed but never pushed,
//    so a follow-up that copies whole sentences of our previous email still went out.
import test from 'node:test';
import assert from 'node:assert/strict';
import { judgesNewOffer, checkDraft } from '../lib/outbox.js';
import { freshFollowupBody } from '../lib/repeatguard.js';

const pitch = 'Hi team, we are launching the NJ Agency Creator Referral Program: refer a creator and earn 10% of their first campaign. Would Lindsay like to join?';
const luma = "Hi Upendra,\n\nThanks for sharing the Creator Referral Program. We're fully focused on our current content projects right now, so we'll pass for now.\n\nBest,\nLindsay's Team";

test('turning down a referral program for the creator is caught (Luma AI x Lindsay, Dec 31)', () => {
  assert.ok(judgesNewOffer(luma));
  assert.ok(judgesNewOffer('Thanks, but the affiliate program is not a fit for us right now.'));
});

test('joining an affiliate or ambassador program for the creator is caught too', () => {
  assert.ok(judgesNewOffer("Hi Ali,\n\nWe'd love to join the ambassador program, count us in!\n\nBest,\nLindsay's Team"));
  assert.ok(judgesNewOffer('Lindsay is happy to take part in the rev-share program.', ''));
});

test('the brand pitch alone tells which offer a plain "we will pass" is about', () => {
  assert.ok(judgesNewOffer("Thanks for thinking of us, we'll pass this time.", pitch));
});

test('a normal reply about the agreed campaign is not flagged', () => {
  assert.equal(judgesNewOffer("Thanks Upendra, the revised cut is attached. Let us know if it's approved.", pitch), false);
  assert.equal(judgesNewOffer("We'll pass your notes to the editor.", ''), false);
  assert.equal(judgesNewOffer('Asking Harsh about the referral program, we will get back to you.', ''), false);
});

test('checkDraft marks such a reply for Harsh (rule 135)', () => {
  const c = checkDraft({ body: luma, creator: 'Lindsay', brandText: pitch });
  assert.ok(c.issues.some((i) => /rule 135/.test(i)), c.issues.join(' | '));
});

const transcript = [
  "📨 2026-12-20 · us (NOOCAP) · Re: Joylo<br />Hi Kim,<br /><br />Just checking in on the script we sent on December 17. Could you let us know if it's approved or what you'd like changed?<br /><br />Best,<br />Chris's Team",
].join('\n');

test('a follow-up that copies a whole sentence of our last email drops the copy (rule 76)', () => {
  const body = "Hi Kim,\n\nJust checking in on the script we sent on December 17. Could you let us know if it's approved or what you'd like changed?\nWe'd love to get Chris filming soon.\n\nBest,\nChris's Team";
  const out = freshFollowupBody(body, transcript);
  assert.doesNotMatch(out, /Just checking in on the script we sent on December 17/);
  assert.match(out, /Chris filming soon/);
  assert.match(out, /^Hi Kim,/);
  assert.match(out, /Chris's Team\s*$/);
});

test('the only question is kept, so the follow-up still asks for something', () => {
  const body = "Hi Kim,\n\nA quick nudge on the script from December 17. Could you let us know if it's approved or what you'd like changed?\n\nBest,\nChris's Team";
  const out = freshFollowupBody(body, transcript);
  assert.match(out, /\?/);
});

test('a follow-up that would be left empty is kept as written, and a fresh one is untouched', () => {
  const copy = "Hi Kim,\n\nJust checking in on the script we sent on December 17.\n\nBest,\nChris's Team";
  assert.equal(freshFollowupBody(copy, transcript), copy);
  const fresh = "Hi Kim,\n\nHope your week is going well. Did the script from December 17 land with the client yet?\n\nBest,\nChris's Team";
  assert.equal(freshFollowupBody(fresh, transcript), fresh);
});
