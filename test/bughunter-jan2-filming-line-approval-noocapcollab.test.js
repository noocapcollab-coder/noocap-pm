// Bug hunter, Jan 2 2027 (12:40 IST run): the nightly test bank (21:43 UTC Jan 1, commit bb75b29) confirmed
// renoise-chris-approval-with-filming-line-dec16 broken again: "read it as script_changes, should be script_approved".
// Rule 103's guard (scriptOkWithFilmingLine) only ran in the creator-inbox path (leads.js), so the same approval landing
// in a noocapcollab thread depended on the reader alone and went to the writer as script changes.
import test from 'node:test';
import assert from 'node:assert/strict';
import { applyTextGuards } from '../lib/inbox.js';

const RENOISE = "Hi team,\n\nThanks for updating the script! When you record the final video, could you say 'I dragged it into Renoise AI Cutting Room' instead of 'I uploaded it to Renoise'? Everything else looks great. We're confirmed for December 28.\n\nBest,\nHelen";

test('an approval with one line to say differently when filming is script_approved in the noocapcollab path', () => {
  const x = { event: 'script_changes', from_role: 'brand', feedback: "Say 'I dragged it into Renoise AI Cutting Room' instead", filming_notes: null };
  applyTextGuards(x, { from: 'Helen <helen@renoise.ai>', text: RENOISE });
  assert.equal(x.event, 'script_approved');
  assert.match(String(x.filming_notes), /Cutting Room/);
  assert.ok(!String(x.feedback || '').trim());
});

test('real script changes asking for a new version stay script_changes', () => {
  const text = "Thanks for the script. Could you change the hook to mention the free trial, and send us the revised script before you record? Everything else looks great.";
  const x = { event: 'script_changes', from_role: 'brand', feedback: 'Change the hook to mention the free trial' };
  applyTextGuards(x, { from: 'Helen <helen@renoise.ai>', text });
  assert.equal(x.event, 'script_changes');
});

test('our own side writing the same words is never a brand approval', () => {
  const x = { event: 'script_changes', from_role: 'noocap', feedback: 'x' };
  applyTextGuards(x, { from: 'noocapcollab@gmail.com', text: RENOISE });
  assert.equal(x.event, 'script_changes');
});
