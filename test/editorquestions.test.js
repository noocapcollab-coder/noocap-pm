import test from 'node:test';
import assert from 'node:assert/strict';
import { isQuestion, quoteIsReal, questionEmail, editorReply } from '../lib/editorquestions.js';

const bot = '999999999999999999', ed = '111111111111111111';
test('editor questions are spotted, reminder replies are not', () => {
  assert.equal(isQuestion({ author: { id: ed }, content: '❓ what do they mean by show the actual procedure' }, { botId: bot }), true);
  assert.equal(isQuestion({ author: { id: ed }, content: 'Should the CapCut logo be the white one or the black one?' }, { botId: bot }), true);
  assert.equal(isQuestion({ author: { id: ed }, content: '11am?' }, { botId: bot }), false);
  assert.equal(isQuestion({ author: { id: ed }, content: 'send' }, { botId: bot }), false);
  assert.equal(isQuestion({ author: { id: bot, bot: true }, content: 'is this approved?' }, { botId: bot }), false);
  assert.equal(isQuestion({ author: { id: ed }, content: 'hey can you check', mentions: [{ id: bot }] }, { botId: bot }), true);
});
test('a quote only counts if the brand really wrote it', () => {
  const src = 'All tutorial sections throughout the video must show the actual procedure.';
  assert.equal(quoteIsReal('must show the actual procedure', src), true);
  assert.equal(quoteIsReal('must show the real workflow on screen', src), false);
  assert.equal(quoteIsReal('show', src), false);
});
test('the brand email is fixed wording around the question', () => {
  const b = questionEmail({ greeting: 'Hi Sophie,', title: 'CapCut × Lindsay (3)', question: 'Should the logo be white or black?', note: 'replace them with the official CapCut logo', creator: 'Lindsay' });
  assert.match(b, /^Hi Sophie,\n\nQuick question from our editor on CapCut × Lindsay \(3\)/);
  assert.match(b, /official CapCut logo/);
  assert.match(b, /Lindsay's Team$/);
});
test('send and edit are read from the editor after the draft', () => {
  const msgs = [{ id: '200', author: { id: ed }, content: 'send' }, { id: '50', author: { id: ed }, content: 'send' }];
  assert.deepEqual(editorReply(msgs, '100', ed), { type: 'send', id: '200' });
  assert.equal(editorReply([{ id: '200', author: { id: '333333333333333333' }, content: 'send' }], '100', ed), null);
  assert.equal(editorReply([{ id: '201', author: { id: ed }, content: 'edit: Is white OK?' }], '100', ed).text, 'Is white OK?');
});

import { ticked } from '../lib/editorquestions.js';
test('a green tick from a person counts, the PM\'s own tick alone does not', () => {
  assert.equal(ticked({ reactions: [{ emoji: { name: '✅' }, count: 1, me: true }] }), false);
  assert.equal(ticked({ reactions: [{ emoji: { name: '✅' }, count: 2, me: true }] }), true);
  assert.equal(ticked({ reactions: [{ emoji: { name: '✅' }, count: 1, me: false }] }), true);
  assert.equal(ticked({ reactions: [{ emoji: { name: '👍' }, count: 3 }] }), false);
  assert.deepEqual(editorReply([], '100', ed, { reactions: [{ emoji: { name: '✅' }, count: 2, me: true }] }), { type: 'send', id: 'tick-100' });
});

import { worthAsking } from '../lib/editorquestions.js';
test('a tick on "done" or a bare link never becomes a brand email', () => {
  assert.equal(worthAsking('done'), false);
  assert.equal(worthAsking('done, uploaded all CTAs'), false);
  assert.equal(worthAsking('https://f.io/abc'), false);
  assert.equal(worthAsking('Should the CapCut logo be the white version or the colour one?'), true);
});
