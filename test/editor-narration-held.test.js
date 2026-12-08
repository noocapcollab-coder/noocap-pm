// Morning check Dec 8 (Dreamina x Chris): a Reply draft "Got it. The editor is making the final adjustments now and
// we'll publish with the tracking link you provided." passed checkDraft after the fixed video_changes_ack had gone
// (rule 5). It must now be held, while the fixed templates and questions are not touched.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, narratesEditorWork } from '../lib/outbox.js';

test('a reply narrating the editor working on brand notes is held', () => {
  const body = "Hi Kepan,<br /><br />Got it. The editor is making the final adjustments now and we'll publish with the tracking link you provided.<br /><br />Best,<br />Chris's Team";
  assert.equal(narratesEditorWork(body), true);
  assert.ok(checkDraft({ body, creator: 'Chris' }).issues.some((i) => /what the editor is doing/.test(i)));
  assert.equal(narratesEditorWork('Our editor is applying your changes and the revised cut follows.'), true);
  assert.equal(narratesEditorWork("We'll check with our editor. Our editors will make those changes."), true);
});

test('fixed ack wording, questions and unrelated mentions are left alone', () => {
  assert.equal(narratesEditorWork("Thanks for the notes. We've passed them to our editor and you'll have the revised cut within 1 to 2 working days."), false);
  assert.equal(narratesEditorWork('Should our editor make the logo larger?'), false);
  assert.equal(narratesEditorWork('Here is the revised cut with the changes you asked for: https://f.io/x'), false);
});

// Afternoon check Dec 8: the test bank writer produced "We are applying those two changes now, and we will use the
// updated tracking link." (dreamina-chris-editor-adjusting-dec7, stillBroken) with no editor named.
test('first-person narration of applying the brand changes is held too', () => {
  const body = "Hi Kepan,<br /><br />We are applying those two changes now, and we will use the updated tracking link.<br /><br />Best,<br />Chris's Team";
  assert.equal(narratesEditorWork(body), true);
  assert.ok(checkDraft({ body, creator: 'Chris' }).issues.some((i) => /what the editor is doing/.test(i)));
  assert.equal(narratesEditorWork("We're making the final adjustments now."), true);
  assert.equal(narratesEditorWork("Here's the revised cut with the changes you asked for: https://f.io/x"), false);
  assert.equal(narratesEditorWork("We've made both changes and the revised cut is here: https://f.io/x"), false);
  assert.equal(narratesEditorWork('Are we making the changes to the intro or the outro?'), false);
});
