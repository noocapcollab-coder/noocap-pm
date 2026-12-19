import test from 'node:test';
import assert from 'node:assert/strict';
import { lessonReaches, lessonQuery } from '../lib/testbank.js';

// Bug hunter, Dec 19: the 03:46 UTC test bank switched off Harsh's 'A video assigned but never started must be chased'
// (an editor-loop lesson) because four writer/reader cases failed, though none of their prompts could include it.
const email = (i) => ({ id: `e${i}`, lesson: `Reply email rule ${i} about brand reply drafts`, when: 'writing a reply to the brand', do: 'answer the brand email', never: 'promise work', area: 'Emails', seen: 3 });
const editor = { id: 'ed', lesson: 'A video assigned but never started must be chased', when: 'an editor has not started an assigned video', do: 'ask the editor in the video thread and tell Harsh near the go-live', never: 'leave a fresh assignment untouched', area: 'Video & editors', seen: 1 };
const lessons = [...Array.from({ length: 14 }, (_, i) => email(i)), editor];

const writerCase = { id: 'dreamina-paypal-not-bank-dec6', kind: 'Writer', expect: { kind: 'Reply' }, email: { subject: 'Payment', text: 'A PayPal link would be preferable, we cannot do bank transfers.' } };
const readerCase = { id: 'promocut-brad-cut-note-not-script-dec9', kind: 'Reader', email: { subject: 'Re: PromoCut', text: 'Could you trim the intro and fix the caption on the first cut?' } };

test('an editor lesson never in a broken case\'s prompt does not get the blame', () => {
  assert.equal(lessonReaches('ed', lessons, [writerCase, readerCase]), false);
});

test('a lesson that was in the prompt still gets the blame', () => {
  assert.equal(lessonReaches('e0', lessons, [writerCase]), true);
  const fewer = [email(0), editor]; // with few lessons every one is in the prompt
  assert.equal(lessonReaches('ed', fewer, [readerCase]), true);
});

test('the writer query mirrors writeEmail (kind, purpose, Emails area)', () => {
  const q = lessonQuery(writerCase);
  assert.match(q.text, /^Reply /);
  assert.deepEqual(q.opts, { areas: ['Emails'] });
  assert.match(lessonQuery(readerCase).text, /trim the intro/);
});
