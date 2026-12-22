// GeeLark x Brad, Dec 22 morning check: the brief's help-link labels ("How to use the eVoucher code? https://…") and our
// own quoted question under AliMail's "From:Ninja Ai Tools" header reached Harsh on WhatsApp as GeeLark's questions.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { latestPart, brandAsks } from '../lib/briefs.js';

const email = [
  'Hi Team,',
  'Here are the next steps:',
  ' * Account setup: Please register for a GeeLark account and share your registered email with me.',
  'Helpful links:',
  ' * Detailed Introduction brief: https://docs.google.com/document/d/1pa95/edit?tab=t.0',
  ' * How to use the eVoucher code? https://docs.google.com/document/d/1pa95/edit?tab=t.o3qux',
  ' * How to get your own GeeLark affiliate link? https://docs.google.com/document/d/1pa95/edit?tab=t.8wdl',
  'Best regards,',
  'Sophia',
  '------------------------------------------------------------------',
  'From:noocap collab <noocapcollab@gmail.com>',
  'Send Time:Tue, Dec 22, 2026, 10:15',
  'Could you share the brief and the contract in this thread?',
].join('\n');

test('AliMail "From:Name" header with no space starts the quoted history', () => {
  const latest = latestPart(email);
  assert.ok(!/share the brief and the contract/.test(latest));
  assert.ok(/register for a GeeLark account/.test(latest));
});

test('a "How to …?" help-link label is not a brand question', () => {
  assert.deepEqual(brandAsks(latestPart(email)), []);
});

test('a real question before a link still counts', () => {
  const qs = brandAsks('Could you update the description to the text in this doc? https://docs.google.com/document/d/abc/edit');
  assert.equal(qs.length, 1);
});
