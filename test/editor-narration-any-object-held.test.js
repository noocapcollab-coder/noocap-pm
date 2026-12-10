// Bug hunter Dec 10 (test bank dreamina-chris-editor-adjusting-dec7, BROKEN at 18:10 UTC): the writer answered Kepan's
// change notes with "We will apply those two logo placements and update the text at 24 to 29 seconds as requested, and
// we are also swapping in the updated tracking link before we send over the revised cut." The narration guards only
// knew "changes/edits/notes" as the object, so this passed checkDraft (rule 5, PM LESSONS 'Brand change notes go to the
// editor'). It must be held; questions, the fixed ack, a delivered cut, script work and caption work are untouched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, narratesEditorWork } from '../lib/outbox.js';

test('first-person edit work tied to the cut is held whatever its object', () => {
  const body = "Hi Kepan,\n\nWe will apply those two logo placements and update the text at 24 to 29 seconds as requested, and we are also swapping in the updated tracking link before we send over the revised cut.\n\nBest,\nChris's Team";
  assert.equal(narratesEditorWork(body), true);
  assert.ok(checkDraft({ body, creator: 'Chris' }).issues.some((i) => /what the editor is doing/.test(i)));
  assert.equal(narratesEditorWork("We're updating the intro text before we publish."), true);
});

test('questions, the fixed ack, delivered cuts, script and caption work are left alone', () => {
  assert.equal(narratesEditorWork('Should we update the logo placement in the cut as well?'), false);
  assert.equal(narratesEditorWork("Thanks for the notes. We've passed them to our editor and you'll have the revised cut within 1 to 2 working days."), false);
  assert.equal(narratesEditorWork("Here's the revised cut with the logo added: https://f.io/x"), false);
  assert.equal(narratesEditorWork("We'll update the script with the new hook and send it back."), false);
  assert.equal(narratesEditorWork("We'll update the caption with your hashtags before we publish."), false);
  assert.equal(narratesEditorWork('We will add your tracking link to the bio once the reel is live.'), false);
});
