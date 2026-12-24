// System check, Dec 24 afternoon: riverside-second-ack-promise-dec6 was BROKEN in the test bank because narratesEditorWork
// missed "I have passed this note to our editor" and "we will get the revised version over to you".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { narratesEditorWork } from '../lib/outbox.js';

test('a reply saying we passed the note to our editor and will send the revised version is caught', () => {
  assert.equal(narratesEditorWork("Hi Jackie, Thanks for catching that. I have passed this note to our editor to ensure the b-roll is updated. We will get the revised version over to you for your final approval. Best, Duncan's Team"), true);
  assert.equal(narratesEditorWork('We have forwarded your feedback to the editor.'), true);
  assert.equal(narratesEditorWork("We'll send the revised cut over by Friday."), true);
});

test('cut emails, script lines and questions are left alone', () => {
  assert.equal(narratesEditorWork('Here is the revised cut with your changes: https://drive.google.com/x'), false);
  assert.equal(narratesEditorWork("We'll send the revised version of the script soon."), false);
  assert.equal(narratesEditorWork('Could you confirm the posting date?'), false);
});
