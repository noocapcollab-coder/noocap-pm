import test from 'node:test';
import assert from 'node:assert/strict';
import { promiseOnly } from '../lib/unanswered.js';

// System check Dec 19 afternoon: CapCut x Chris hourly-check draft promised to keep Mia posted with the updated script.
test('"keep you posted with the updated script" is only a promise', () => {
  assert.equal(promiseOnly("Hi Mia,<br /><br />Thanks for the notes. We'll get these hook revisions worked in and keep you posted with the updated script.<br /><br />Best,<br />Chris's Team"), true);
  assert.equal(promiseOnly('Hi Mia, we will keep you updated.'), true);
});
test('a reply that hands something over is not a promise', () => {
  assert.equal(promiseOnly('Hi Mia, here is the caption you asked for: "CapCut partnered with me on this one".'), false);
});
