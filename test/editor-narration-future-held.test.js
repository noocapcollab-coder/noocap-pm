// Bug hunter Dec 8 (test bank dreamina-chris-editor-adjusting-dec7, still broken at 18:20 UTC after c614ca2): the writer
// answered Kepan's two change notes with "We will make those two changes to show the logo ... and use the updated
// tracking link before we publish." The first-person guard only knew the present tense ("we are applying"), so a
// reply describing the edit work and promising the publish passed checkDraft (rule 5, PM LESSONS 'Brand change notes
// go to the editor'). It must be held; questions, the fixed ack, a delivered revised cut and script work are untouched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, narratesEditorWork } from '../lib/outbox.js';

test('future-tense first-person narration of the brand changes is held', () => {
  const body = "Hi Kepan,<br /><br />We will make those two changes to show the logo in the top right for five seconds at the start and end, add the voiceover line at 24 to 29 seconds, and use the updated tracking link before we publish.<br /><br />Best,<br />Chris's Team";
  assert.equal(narratesEditorWork(body), true);
  assert.ok(checkDraft({ body, creator: 'Chris' }).issues.some((i) => /what the editor is doing/.test(i)));
  assert.equal(narratesEditorWork("We'll apply both changes and publish with the new link."), true);
  assert.equal(narratesEditorWork('We will now make the requested edits.'), true);
});

test('questions, the fixed ack, delivered cuts and script changes are left alone', () => {
  assert.equal(narratesEditorWork('Should we make those changes to the intro as well?'), false);
  assert.equal(narratesEditorWork("Thanks for the notes. We've passed them to our editor and you'll have the revised cut within 1 to 2 working days."), false);
  assert.equal(narratesEditorWork("We've made both changes and the revised cut is here: https://f.io/x"), false);
  assert.equal(narratesEditorWork("We'll make those changes to the script and send it back."), false);
});
