// Bug hunter Dec 6: replies written straight into PM OUTBOX with no Subject and no Deal (HoneyBook x Chris to Dori,
// Zeely x Duncan to Victoria) went to the brand with an empty Subject line. preflight now fills it from the deal or holds it.
import test from 'node:test';
import assert from 'node:assert/strict';
import { preflight } from '../lib/preflight.js';

const body = "Hi Dori,\n\nThanks for sending the link over, we'll share the live link here as soon as it's up.\n\nBest,\nChris's Team";

test('a reply with no subject and no deal is held, never sent with an empty Subject line', () => {
  const r = preflight({ kind: 'Reply', to: 'dori@narrativegroup.co', replyTo: '<CAMB8@mail.gmail.com>', threadId: '1a1e60af46e39868', subject: '', body }, null);
  assert.match(r.hold.join(' '), /no subject/);
});

test("a reply that answers one email with an empty subject takes the deal's thread subject", () => {
  const deal = { creator: 'Chris', threadId: '1a1e60af46e39868', messageRfc: '<CAMB8@mail.gmail.com>', threadSubject: 'HoneyBook x Chris', threadCc: '' };
  const r = preflight({ kind: 'Reply', to: 'dori@narrativegroup.co', replyTo: '<CAMB8@mail.gmail.com>', threadId: '1a1e60af46e39868', subject: '  ', body }, deal);
  assert.equal(r.hold.length, 0);
  assert.equal(r.draft.subject, 'Re: HoneyBook x Chris');
});

test('a reply with its own subject is left alone', () => {
  const r = preflight({ kind: 'Reply', to: 'a@b.co', replyTo: '<x@y.z>', subject: 'Re: x', body }, null);
  assert.equal(r.hold.length, 0);
  assert.equal(r.draft.subject, 'Re: x');
});
