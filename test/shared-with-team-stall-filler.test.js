// Bug hunter, Dec 6. The test bank gate at 19:46 UTC scored capcut-brad-answer-newest-nov19 BROKEN (failed twice):
// Alisa asked whether Brad's video can be produced this week or next, and the writer answered only "I have shared your
// message with the team to confirm our production schedule." That is a stall that answers nothing and promises a later
// answer only Harsh can give (rules 4, 6 and 76: a timeline ask gets Harsh's date). FILLER had no shape for "shared /
// passed your message with the team to confirm ...", so checkDraft let it through and the hourly reply check would
// have drafted it as a Reply instead of leaving the ask to Harsh.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { checkDraft, autoHoldReason, hasUngivenFiller } from '../lib/outbox.js';
import { promiseOnly } from '../lib/unanswered.js';

const wrap = (who, s) => `Hi ${who},\n\n${s}\n\nBest,\nBrad's Team`;

test('"shared your message with the team to confirm our schedule" is a stall promise', () => {
  for (const line of [
    'I have shared your message with the team to confirm our production schedule.',
    "We've passed your question on to our production team so they can confirm the timeline.",
    'We have forwarded your request to the team and they will get back to you with the dates.',
    'I just shared this message with our team to check the earliest timeline.',
  ]) {
    assert.ok(hasUngivenFiller(wrap('Alisa', line)), line);
    assert.ok(checkDraft({ body: wrap('Alisa', line) }).issues.some((i) => /promises to send/.test(i)), line);
    assert.ok(autoHoldReason({ body: wrap('Alisa', line), why: 'Reply', creator: 'Brad' }), line);
    assert.ok(promiseOnly(wrap('Alisa', line)), line);
  }
});

test('a real hand-over or a plain fact is not a stall', () => {
  for (const line of [
    "I've passed your notes to our editor, and the revised cut will follow in 1 to 2 working days.",
    'We have shared the script with you in this thread.',
    'Thanks, we have received your message.',
  ]) {
    assert.ok(!hasUngivenFiller(wrap('Alisa', line)), line);
  }
});
