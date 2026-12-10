// System check Dec 10 afternoon: the hourly reply check drafted thank-you-only replies to paid deals (Gamut x Lindsay,
// Weglot x Lindsay, Manyfast x Duncan, Dec 3-4). A wrap-up of thanks and "great working with you" says nothing (rule 77).
import test from 'node:test';
import assert from 'node:assert/strict';
import { hollowReply } from '../lib/unanswered.js';
import { emptyBody } from '../lib/outbox.js';

const hollow = [
  "Hey Iddo,\n\nThanks so much for the payment and for the kind words about the video. It was great working with you and the team at Gamut, and we really appreciated how smooth the whole process was.\n\nBest,\nLindsay's Team",
  "Hi there,\n\nThanks so much for confirming the invoice and for a smooth partnership. We really enjoyed working with you and Weglot.\n\nBest,\nLindsay's Team",
  "Hi Seungjoo,\n\nThanks so much for the kind words and for being such a pleasure to work with on this one. We'd love to collaborate again whenever you have a project in mind.\n\nBest,\nDuncan's Team",
];
const real = [
  "Hi Konan,\n\nThanks for the feedback. We've passed your notes to our editor and you'll have the revised cut within 1 to 2 working days, here in this thread.\n\nBest,\nDuncan's Team",
  "Hi May,\n\nThanks for the clip and the suggested voiceover. We'll use the Christmas Countdown clip in the closing CTA with that mention, as you suggested.\n\nBest,\nLindsay's Team",
  "Hi Jun,\n\nThanks for the billing details, here is the invoice: https://invoice.stripe.com/x\n\nBest,\nDuncan's Team",
  "Hi Zoey,\n\nThanks for the notes, here's the revised cut: https://f.io/abc\n\nBest,\nDuncan's Team",
];

test('thank-you-only wrap-ups are hollow (Gamut, Weglot, Manyfast, Dec 3-4)', () => {
  for (const b of hollow) { assert.equal(hollowReply(b), true, b); assert.equal(emptyBody(b), true, b); }
});
test('a thanks that carries what we did or will do is a real email', () => {
  for (const b of real) assert.equal(emptyBody(b), false, b);
  for (const b of real.slice(0, 2)) assert.equal(hollowReply(b), false, b);
});
