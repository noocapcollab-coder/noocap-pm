import test from 'node:test';
import assert from 'node:assert/strict';
import { saveChat } from '../lib/chats.js';
import { notion } from '../lib/notion.js';

// Bug hunter Dec 23: four WhatsApp saves failed with Notion 400 "Unable to persist invalid unicode character"
// (push 12:34 and 13:24 UTC, info ask 11:48, contract 15:44). The chat transcript was cut into 1900-character pieces
// in the middle of an emoji (🙋, 💸...), leaving half a surrogate pair in each piece, so the whole save was refused and
// the queued question or alert record was lost.
const lone = (s) => /[\uD800-\uDBFF](?![\uDC00-\uDFFF])|(?<![\uD800-\uDBFF])[\uDC00-\uDFFF]/.test(s);

function capture() {
  const bodies = [];
  const orig = globalThis.fetch;
  globalThis.fetch = async (url, opts) => { bodies.push(opts.body); return { ok: true, status: 200, json: async () => ({ id: 'page-1' }) }; };
  return { bodies, restore: () => { globalThis.fetch = orig; } };
}

test('a chat whose transcript has an emoji across a 1900-character piece boundary saves with whole emoji', async () => {
  // "PM: " + 1000 + "\n\n" + "PM: " is 1010 characters, so the emoji starts at index 1899 and straddles the first
  // piece boundary (each message is kept to 1500 characters, hence two messages)
  const first = 'a'.repeat(1000);
  const content = 'x'.repeat(889) + '🙋 Polar × Valeri is asking for: the ad code';
  const { bodies, restore } = capture();
  try {
    await saveChat({ chatId: 'chat-1', channel: 'whatsapp', messages: [{ role: 'assistant', content: first, at: '2026-12-23T11:47:00Z' }, { role: 'assistant', content, at: '2026-12-23T11:48:00Z' }] });
  } finally { restore(); }
  const sent = JSON.parse(bodies[0]);
  for (const prop of ['Transcript', 'Data']) {
    const pieces = sent.properties[prop].rich_text.map((t) => t.text.content);
    for (const p of pieces) assert.ok(!lone(p), `${prop} piece has half an emoji`);
    assert.ok(pieces.join('').includes('🙋'), `${prop} keeps the emoji`);
  }
});

test('notion() never sends half a surrogate pair, whatever a caller cut', async () => {
  const { bodies, restore } = capture();
  try {
    await notion('PATCH', '/pages/x', { properties: { Details: { rich_text: [{ text: { content: '💸 paid'.slice(0, 1) } }] } } });
  } finally { restore(); }
  assert.ok(!/\\ud[89ab]/i.test(bodies[0]), 'the request body holds an escaped lone surrogate');
});
