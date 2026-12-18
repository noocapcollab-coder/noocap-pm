import test from 'node:test';
import assert from 'node:assert/strict';
import { feedbackComingLater, ownWords } from '../lib/unanswered.js';

const viva = `Hi ,

Our team is currently expecting to complete all product updates by December 29. We've received your script, thank you for sending it over!

Once the latest updates are completed, I'll review everything with our team and get back to you as soon as possible with any necessary revisions or feedback.

Best regards,
Jessie

noocap collab <noocapcollab@gmail.com> 于2026年12月16日周三 19:05写道：
> 1. Hook: please change the first line`;

test('VivaVideo Dec 17: "get back to you with any revisions or feedback" is feedback later, not notes', () => {
  assert.equal(feedbackComingLater(viva), true);
});
test('Chinese Gmail quote header ends the brand\'s own words', () => {
  assert.ok(!ownWords(viva).includes('please change'));
  assert.ok(ownWords('Looks good\n\nAm Mi., 16. Dez. 2026 um 19:05 schrieb Team <a@b.c>:\n> old').trim() === 'Looks good');
});
test('real notes are still notes', () => {
  assert.equal(feedbackComingLater('Hi, notes below:\n1. Please change the hook\n2. Cut the intro\nThen I can get back to you on any other revisions.'), false);
});
