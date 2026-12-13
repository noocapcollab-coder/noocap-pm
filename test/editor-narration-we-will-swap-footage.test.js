// Bug hunter Dec 13 (Atoms x Lindsay, test bank 15:26 UTC): atoms-lindsay-working-on-cut-no-editor-dec13 stayed "not
// fixed yet" after b31b37a3. The writer now answers May's four change notes with "We will swap out the screenshots in the
// Atoms build section for actual screen recordings, trim the Skool mention ..., record the full Everview Remix workflow
// ..., and replace the Christmas clip with the new 4K version." WE_EDIT_FOR_CUT matched "we will swap" but CUT_OR_PUBLISH
// only knew "the cut/video", "new version" and logos, so "the new 4K version", screenshots, screen recordings and clips
// did not tie the sentence to the cut, and checkDraft and the hourly reply check let it through (rule 5, PM LESSONS
// 'Brand change notes go to the editor').
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, narratesEditorWork } from '../lib/outbox.js';

const ATOMS = "Hi May,\n\nThanks for the feedback. We will swap out the screenshots in the Atoms build section for actual screen recordings, trim the Skool mention down to one or two sentences, record the full Everview Remix workflow in the second half, and replace the Christmas clip with the new 4K version.\n\nBest,\nLindsay's Team";

test('"we will swap out the screenshots ... replace the clip with the new 4K version" is editor narration', () => {
  assert.equal(narratesEditorWork(ATOMS), true);
  assert.ok(checkDraft({ body: ATOMS, creator: 'Lindsay' }).issues.length > 0);
  assert.equal(narratesEditorWork("We'll trim the intro and replace the footage at 01:20 with a screen recording."), true);
  assert.equal(narratesEditorWork('We will cut the b-roll in the opening section down to five seconds.'), true);
});

test('script, caption and plain scheduling replies are still left alone', () => {
  assert.equal(narratesEditorWork('We will swap the hook in the script for your suggested line.'), false);
  assert.equal(narratesEditorWork("We'll add your hashtags to the caption when the video goes live."), false);
  assert.equal(narratesEditorWork('We will confirm the posting date with Lindsay tomorrow.'), false);
  assert.equal(narratesEditorWork('Could we replace the clip at 10:20 with the 4K version you mentioned?'), false);
});
