import test from 'node:test';
import assert from 'node:assert/strict';
import { learnable, wrapReply, templateOk } from '../lib/replytemplates.js';

// Harsh, Dec 6: a reply sent once becomes a fixed reply, unless it is about one deal
test('plain replies are learnable', () => {
  assert.equal(learnable('Sounds great, thanks for the update!', { brand: 'Framia Pro' }), true);
  assert.equal(learnable("Thanks for confirming! We'll keep an eye out for the brief."), true);
});
test('deal-specific replies are not', () => {
  assert.equal(learnable('We can do it for $1,600'), false);
  assert.equal(learnable('It goes live on Friday, thanks!'), false);
  assert.equal(learnable('Here is the link https://f.io/abc'), false);
  assert.equal(learnable('Please send the invoice details'), false);
  assert.equal(learnable('Thanks Framia Pro team, sounds good!', { brand: 'Framia Pro' }), false);
  assert.equal(learnable('ok'), false);
  assert.equal(learnable('Video 2 is coming'), false);
});
test('wrapped replies read like every template', () => {
  const b = wrapReply('Hi Vera,\n\nSounds great, thanks for the update!\n\nBest,\nDuncan');
  assert.equal(b, "Hi {name},\n\nSounds great, thanks for the update!\n\nBest,\n{creator}'s Team");
  assert.ok(templateOk(b));
});
