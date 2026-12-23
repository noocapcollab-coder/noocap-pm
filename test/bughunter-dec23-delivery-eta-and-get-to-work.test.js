// Bug hunter Dec 23 (test bank 06:56 UTC): two writer drafts slipped past checkDraft.
// runway-chris-new-thread-approval-dec22: "You can expect to receive the video draft by EOD today, 23rd December", a
// delivery time nobody on our side gave (rules 4, 6, 91). atoms-lindsay-working-on-cut-no-editor-dec13: "We will get
// to work on these edits, including replacing the screenshots ...", AI narration of the editor's work (rule 5).
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, narratesEditorWork, promisesDelivery } from '../lib/outbox.js';

const RUNWAY = "Hi Natalie,\n\nThanks for the update. We have received the feedback for Video 2 and are currently working on it. You can expect to receive the video draft by EOD today, 23rd December.\n\nBest,\nChris's Team";
const ATOMS = "Hi May,\n\nThanks for the feedback. We will get to work on these edits, including replacing the screenshots with the requested screen recordings, adjusting the Skool mention, updating the Atoms Remix workflow, and swapping in the 4K version of the Christmas clip.\n\nBest,\nLindsay's Team";

test('"you can expect the draft by EOD today" is a delivery time only Harsh gives', () => {
  assert.equal(promisesDelivery(RUNWAY), true);
  assert.ok(checkDraft({ body: RUNWAY, creator: 'Chris' }).issues.some((i) => /delivery time/.test(i)));
  assert.equal(promisesDelivery("We'll send the revised script by Friday."), true);
  assert.equal(promisesDelivery("You'll have the cut by end of day tomorrow."), true);
});

test('plain replies, questions and the fixed working-days ack are not delivery promises', () => {
  assert.equal(promisesDelivery('Could you confirm the payment by Friday?'), false);
  assert.equal(promisesDelivery("We'll share the live link here."), false);
  assert.equal(promisesDelivery("We've passed your notes to our editor, and you'll have the revised cut within 1 to 2 working days."), false);
  assert.equal(promisesDelivery('Please share the live links by Friday so we can process payment.'), false);
});

test('"we will get to work on these edits" is editor narration', () => {
  assert.equal(narratesEditorWork(ATOMS), true);
  assert.ok(checkDraft({ body: ATOMS, creator: 'Lindsay' }).issues.some((i) => /editor is doing/.test(i)));
  assert.equal(narratesEditorWork("We'll start working on the changes to the cut now."), true);
  assert.equal(narratesEditorWork('We will get to work on the script changes you sent.'), false);
});
