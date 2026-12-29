// Bug hunter Dec 29: rule 131 / PM LESSONS (Runway AI x Chris, Dec 28) had no code guard. Natalie approved Video 1,
// listed additions still to make and asked "Do these dates work for you?" about Dec 30 / Dec 31. awaitsOurConfirmation
// only knew "please confirm ..." wording and harshQuestionIn only slots, rates and codes, so needs_our_info stayed
// false: the inbox drafted the fixed video_approved_ack ("Thanks for approving the video! We'll get it posted") and the
// dates question never reached Harsh (morning check Dec 29 rewrote it by hand). A brand asking whether a date or
// schedule works for us is waiting on our confirmation, which is Harsh's to give, so the approval thank-you is skipped
// and he is asked on WhatsApp (feedbackNeedsHarsh).
import test from 'node:test';
import assert from 'node:assert/strict';
import { awaitsOurConfirmation, feedbackNeedsHarsh } from '../lib/inbox.js';

const runway = "Hi team, Video 1 is approved! Just a few additions before posting: please add the Runway logo at the end and the promo code on screen. We'd like to post Video 1 on December 30 and Video 2 on December 31. Do these dates work for you?";

test('a brand asking whether its posting dates work for us awaits our confirmation (Runway AI x Chris, Dec 28)', () => {
  assert.match(awaitsOurConfirmation(runway), /Do these dates work for you\?/);
  assert.ok(awaitsOurConfirmation('Could we go live on Dec 30? Does that work for Chris?'));
  assert.ok(awaitsOurConfirmation('We plan to publish on Monday the 4th. Would that schedule work on your side?'));
  assert.ok(awaitsOurConfirmation('Is January 5th okay for the go-live?'));
});

test('...so the approval goes to Harsh instead of the fixed thank-you', () => {
  const x = { event: 'video_feedback', video_approved: true, needs_reply: true, needs_our_info: !!awaitsOurConfirmation(runway) };
  assert.equal(feedbackNeedsHarsh(x), true);
});

test('questions that are not about a date or schedule stay out', () => {
  assert.equal(awaitsOurConfirmation('The video is approved, great work! Does the caption need anything else from us?'), '');
  assert.equal(awaitsOurConfirmation('Does the new version work on mobile?'), '');
  assert.equal(awaitsOurConfirmation('Approved, please go ahead and post it with #ad. Thanks!'), '');
  assert.equal(awaitsOurConfirmation('We posted it on December 30, does the link work for you?'), '');
});
