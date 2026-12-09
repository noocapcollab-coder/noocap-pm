import test from 'node:test';
import assert from 'node:assert/strict';
import { cutNotesNotScript, lastSentKind } from '../lib/verify.js';

// PromoCut x Brad, Dec 9: round 6 of the cut went to Nicole at 08:29 UTC; the client's note at 17:14 was read as
// script_changes by both readers and sent to the script writer instead of the editor (night system check).
const transcript = [
  '📨 2026-11-04 · us (NOOCAP) · Re: New paid collaboration with PromoCut\nHi there,\n\nThe script is attached for your review.\n[attached: PromoCut_Brad_Script.pdf]',
  '📨 2026-12-09 · us (NOOCAP) · Re: New paid collaboration with PromoCut\nHi Nicole,\n\nHere is the revised cut of the PromoCut video, incorporating the changes you asked for:\n\nhttps://f.io/XGWrdOpT',
].join('\n\n');
const note = "Here's the client response: When he gets to translation, can he show which language he picks and let us hear a couple seconds of the translated clip? With that he's good to go!";

test('notes after a cut, past the script, are cut notes', () => {
  assert.equal(lastSentKind(transcript), 'cut');
  assert.equal(cutNotesNotScript({ event: 'script_changes' }, 'Submitted', lastSentKind(transcript), note), true);
});

test('script stage, a script sent last, or notes that name the script stay script changes', () => {
  assert.equal(cutNotesNotScript({ event: 'script_changes' }, 'Script Sent', 'cut', note), false);
  assert.equal(cutNotesNotScript({ event: 'script_changes' }, 'Submitted', 'script', note), false);
  assert.equal(cutNotesNotScript({ event: 'script_changes' }, 'Submitted', 'cut', 'Please update the script for video 2.'), false);
  assert.equal(cutNotesNotScript({ event: 'video_feedback' }, 'Submitted', 'cut', note), false);
});
