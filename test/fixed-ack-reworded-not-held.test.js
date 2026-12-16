// Bug hunter (Dec 16): PM LESSONS "A fixed acknowledgement that would repeat our earlier email word for word is reworded
// around what the brand just sent" had no code guard. Renoise x Chris (05:45 UTC) and Fotor x Chris (06:37 UTC) each got
// script_changes_ack / video_changes_ack matching our Dec 7 / Dec 9 email word for word, so sendGuard held both as
// "Needs you" and the brands' new notes waited for Harsh. The ack keeps its promise and timing but opens with the date
// of the brand's new notes, so it is a new email and sends on its own.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { freshAckBody, repeatsEarlier } from '../lib/repeatguard.js';

const ack = "Hi Helen,\n\nThanks for the notes. We've passed them to our writer and you'll have the revised script within 2 to 3 working days, here in this thread.\n\nBest,\nChris's Team";
const transcript = [
  "📨 2026-12-06 · brand (Helen) · Re: [Renoise] Instagram<br />Some notes on the script",
  "📨 2026-12-07 · us (NOOCAP) · Re: [Renoise] Instagram<br />Hi Helen,<br /><br />Thanks for the notes. We've passed them to our writer and you'll have the revised script within 2 to 3 working days, here in this thread.<br /><br />Best,<br />Chris's Team",
  "📨 2026-12-16 · brand (Helen) · Re: [Renoise] Instagram<br />More comments on the review page",
].join('\n');

test('a changes ack that repeats our earlier one opens with the new notes and keeps the timing', () => {
  assert.ok(repeatsEarlier(ack, transcript), 'fixture repeats the Dec 7 email');
  const out = freshAckBody(ack, transcript);
  assert.equal(repeatsEarlier(out, transcript), null);
  assert.match(out, /^Hi Helen,\n\nThanks for the new round of notes you sent on December 16\. We've passed them to our writer and you'll have the revised script within 2 to 3 working days/);
  assert.match(out, /Best,\nChris's Team$/);
});

test('a first ack in the thread is left exactly as the template wrote it', () => {
  assert.equal(freshAckBody(ack, transcript.split('\n')[0]), ack);
});

test('createDraft rewords changes acks before the send guard sees them', () => {
  const src = readFileSync(new URL('../lib/outbox.js', import.meta.url), 'utf8');
  const i = src.indexOf('freshAckBody(plainBody');
  assert.ok(i > 0 && i < src.indexOf('async function sendGuard'));
  assert.match(src, /\/\\\[template:\(\?:script\|video\)_changes_ack\\\]\//);
});
