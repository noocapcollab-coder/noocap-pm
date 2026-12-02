// System check Dec 2 night: Riverside x Duncan, Jackie's "Also, would it be possible to write the prompts out a bit
// larger to make them easier to read?" (11 minutes after our ack) was read as a plain reply and never reached the editor.
import test from 'node:test';
import assert from 'node:assert/strict';
import { cutChangeAsk } from '../lib/inbox.js';

test('a change asked as a question is a note for the editor', () => {
  const t = 'Hi Duncan,\n\nThank you!! Also, would it be possible to write the prompts out a bit\nlarger to make them easier to read?\n\nBest,\nJackie';
  assert.match(cutChangeAsk(t.replace(/\n(?!\n)/g, ' ')), /write the prompts out a bit larger/);
  assert.ok(cutChangeAsk('Could you also make the logo bigger in the intro?'));
});

test('asks to send, post or share are not changes to the cut', () => {
  assert.equal(cutChangeAsk('Could you send over the invoice?'), '');
  assert.equal(cutChangeAsk('Would it be possible to post it on Friday?'), '');
  assert.equal(cutChangeAsk('Could you share the ad code once it is live?'), '');
  assert.equal(cutChangeAsk('Thanks, looks great!'), '');
});
