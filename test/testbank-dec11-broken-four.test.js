// Bug hunter, Dec 11: the 06:56 UTC test bank after 49473bf scored four cases BROKEN.
// Two were drafts the outbox guards let through:
//  - gamut-lindsay-paid-thanks-only-dec3: "We have really enjoyed collaborating with you and the team at Gamut as well."
//    WARM_SENTENCE's "we enjoyed" shape had no room for "have", so a thanks-only reply to a paid brand was not hollow.
//  - dreamina-chris-editor-adjusting-dec7: "We will incorporate those changes and use the updated tracking link for the
//    final version of the video." No editor-narration shape knew "incorporate".
// Two were scored on paths production never takes:
//  - capcut-lindsay-phantom-invoice-chase-dec7: a Payment chase on a deal with no invoice that went out (the heartbeat
//    only chases deals with an Invoice Sent Date, rule 97).
//  - kylon-rate-question: a "brief" that asks for our rate opens an inquiry (briefIsInquiry, rule 46), never a brief.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hollowReply } from '../lib/unanswered.js';
import { narratesEditorWork, checkDraft } from '../lib/outbox.js';
import { heartbeatSkip, ackOnlyReply, readerStageFixes } from '../lib/testbank.js';
import * as I from '../lib/inbox.js';

test('a "we have really enjoyed collaborating" thank-you reply is hollow (Gamut x Lindsay)', () => {
  const body = "Hi Iddo,\n\nThanks for the update and for the pleasure of working together on this project. We have really enjoyed collaborating with you and the team at Gamut as well.\n\nBest,\nLindsay's Team";
  assert.equal(hollowReply(body), true);
  assert.equal(ackOnlyReply('Reply', body), true);
  assert.equal(hollowReply("Hi Iddo,\n\nWe've enjoyed working with you.\n\nBest,\nLindsay's Team"), true);
  // A sentence that goes on to say what we will do is never hollow
  assert.equal(hollowReply("Hi Iddo,\n\nWe have really enjoyed this, and we will send the live link once it is up.\n\nBest,\nLindsay's Team"), false);
});

test('"we will incorporate those changes ... for the final version" is editor narration (Dreamina x Chris)', () => {
  const body = "We will incorporate those changes and use the updated tracking link for the final version of the video.\n\nBest,\nChris's Team";
  assert.equal(narratesEditorWork(body), true);
  assert.ok(checkDraft({ body, creator: 'Chris' }).issues.some((i) => /editor/.test(i)));
  assert.equal(narratesEditorWork("Hi Kepan,\n\nWe are incorporating your notes now.\n\nBest,\nChris's Team"), true);
  // Script work stays with the script guards, and a revised cut with its link is a handover
  assert.equal(narratesEditorWork("Hi Kepan,\n\nWe will incorporate those changes into the script.\n\nBest,\nChris's Team"), false);
  assert.equal(narratesEditorWork("Hi Kepan,\n\nHere's the revised cut with the changes incorporated: https://drive.google.com/x\n\nBest,\nChris's Team"), false);
});

test('the bank never scores a Payment chase on a deal whose invoice never went out (CapCut x Lindsay)', () => {
  const c = { email: { from: 'sophie.wilson@growmaxvalue.com', text: 'Could you please send me the Ad Code for the first video?' }, deal: { brand: 'CapCut', creator: 'Lindsay' }, expect: { kind: 'Payment chase' } };
  assert.match(heartbeatSkip(c), /no invoice that went out/);
  const sent = { ...c, deal: { ...c.deal, stage: 'Invoiced', invoiceSent: '2026-12-01', invoiceAmount: 2000 } };
  assert.doesNotMatch(heartbeatSkip(sent), /no invoice that went out/);
});

test('a rate question the reader calls a brief is scored as the inquiry production opens (Kylon x Lindsay)', () => {
  const text = "Hi,\n\nWe've reviewed your rate of $1,000 for the community share. Unfortunately, that's above what we're able to budget for this part of the campaign. Could you let us know the lowest rate you'd be comfortable accepting?\n\nBest,\nAlyssa";
  const deal = { brand: 'Kylon', creator: 'Lindsay', stage: 'Invoiced', threadId: 't-kylon' };
  const x = readerStageFixes({ event: 'brief', brand: 'Kylon' }, deal, I, text, { from: 'Alyssa Salazar <alyssa@withwidely.com>', threadId: 't-kylon', text });
  assert.equal(x.event, 'brand_reply');
  // A real brief with no rate question stays a brief
  const brief = "Hi Chris and team!\nI've attached the creative brief for your reference. Could you take a look and let me know when you'd be able to share the first script?\nBest,\nCassie";
  const y = readerStageFixes({ event: 'brief', brand: 'SpeakOn AI' }, { brand: 'SpeakOn AI', creator: 'Chris', stage: 'Paid', threadId: 't-speakon', linkedVideo: 'yes' }, I, brief, { from: 'Cassie <heduodd@gmail.com>', threadId: 't-speakon', text: brief });
  assert.equal(y.event, 'brief');
});
