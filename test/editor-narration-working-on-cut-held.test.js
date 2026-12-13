// Bug hunter Dec 13 (Atoms x Lindsay, hourly reply check 07:32 UTC): May's four change notes on the first cut found no
// Video Intake row, so they never reached an editor (Harsh was asked at 05:40), the fixed video_changes_ack did not go,
// and the reply check's AI draft told her "We've got all four edits and are working on the revised cut now". The
// narration guard missed it because "we" stood before "got", not before "are working" (rule 5, PM LESSONS 'Brand change
// notes go to the editor'). It must count as editor narration, so the reply check holds it for Harsh.
import test from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, narratesEditorWork } from '../lib/outbox.js';
import { readFileSync } from 'node:fs';

const ATOMS = "Hi May,\n\nThanks for the detailed feedback. We've got all four edits and are working on the revised cut now, incorporating the screen recordings in place of screenshots, tightening the Skool section, capturing the full Remix workflow, and swapping in the 4K Christmas clip.\n\nBest,\nLindsay's Team";

test('"we have the edits and are working on the revised cut" is editor narration', () => {
  assert.equal(narratesEditorWork(ATOMS), true);
  assert.ok(checkDraft({ body: ATOMS, creator: 'Lindsay' }).issues.some((i) => /what the editor is doing/.test(i)));
  assert.equal(narratesEditorWork("We're working on the revised cut and will share it soon."), true);
  assert.equal(narratesEditorWork('We are now preparing the updated version with your three changes.'), true);
});

test('the fixed ack, questions, script and caption work are still left alone', () => {
  assert.equal(narratesEditorWork("Thanks for the notes. We've passed them to our editor and you'll have the revised cut within 1 to 2 working days."), false);
  assert.equal(narratesEditorWork('Are we working on the revised cut for both videos?'), false);
  assert.equal(narratesEditorWork("We're working on the revised script now."), false);
  assert.equal(narratesEditorWork("We're adding your hashtags to the caption of the video."), false);
  assert.equal(narratesEditorWork('We are working on the launch date with Lindsay and will confirm it.'), false);
});

test('the hourly reply check holds an AI reply that narrates editor work', () => {
  const src = readFileSync(new URL('../lib/unanswered.js', import.meta.url), 'utf8');
  assert.match(src, /narratesEditorWork\(mail\.body\)\) throw new HeldForHarsh/);
});
