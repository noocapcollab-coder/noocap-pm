// Harsh, Dec 13: long silences on WhatsApp while the PM was thinking. The typing dots vanish after 25 s, so they are
// sent again every 20 s, and one short note goes out if nothing has been sent after 30 s.
import test from 'node:test';
import assert from 'node:assert/strict';
import { keepTyping, endTyping, stopTypingTo, typingFor, SLOW_NOTE } from '../lib/whatsapp.js';

const flush = () => new Promise((ok) => setImmediate(ok));
function fakes() {
  const reads = [];
  const sent = [];
  return {
    reads, sent,
    read: async (id) => { reads.push(id); },
    send: async (payload, opts) => { sent.push({ payload, opts }); },
  };
}

test('the dots are sent again every 20 s until the message is handled', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const f = fakes();
  keepTyping('91 98765 43210', 'wamid.A', { read: f.read, send: f.send, noteAfter: 1e9 });
  t.mock.timers.tick(20000);
  t.mock.timers.tick(20000);
  assert.deepEqual(f.reads, ['wamid.A', 'wamid.A']);
  endTyping('wamid.A');
  t.mock.timers.tick(60000);
  assert.equal(f.reads.length, 2);
  assert.equal(typingFor('919876543210'), null);
});

test('a quick answer never gets the slow note', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const f = fakes();
  keepTyping('919876543210', 'wamid.B', { read: f.read, send: f.send });
  t.mock.timers.tick(12000);
  stopTypingTo('+91 98765 43210'); // the answer went out
  t.mock.timers.tick(60000);
  assert.equal(f.sent.length, 0);
  assert.equal(f.reads.length, 0);
});

test('a slow answer gets one note after 30 s, and the dots carry on after it', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const f = fakes();
  const s = keepTyping('919876543210', 'wamid.C', { read: f.read, send: f.send });
  t.mock.timers.tick(30000);
  await flush();
  assert.equal(f.sent.length, 1);
  assert.equal(f.sent[0].payload.text.body, SLOW_NOTE);
  assert.equal(f.sent[0].opts.keepTyping, true);
  assert.equal(s.noted, true);
  const readsAfterNote = f.reads.length; // one from the 20 s tick, one re-shown right after the note
  assert.equal(readsAfterNote, 2);
  t.mock.timers.tick(90000);
  await flush();
  assert.equal(f.sent.length, 1, 'only one note, however long it takes');
  assert.ok(f.reads.length > readsAfterNote);
  endTyping('wamid.C');
});

test('a newer message in the same burst takes over, and the older one finishing does not stop it', (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const f = fakes();
  keepTyping('919876543210', 'wamid.old', { read: f.read, send: f.send, noteAfter: 1e9 });
  keepTyping('919876543210', 'wamid.new', { read: f.read, send: f.send, noteAfter: 1e9 });
  endTyping('wamid.old'); // the older message yields to the newer one
  assert.equal(typingFor('919876543210')?.id, 'wamid.new');
  t.mock.timers.tick(20000);
  assert.deepEqual(f.reads, ['wamid.new']);
  endTyping('wamid.new');
  assert.equal(typingFor('919876543210'), null);
});

test('sending the answer stops the dots, and marking the message read does not', async (t) => {
  t.mock.timers.enable({ apis: ['setInterval', 'setTimeout'] });
  const { sendText, markRead } = await import('../lib/whatsapp.js');
  const real = globalThis.fetch;
  globalThis.fetch = async () => ({ ok: true, json: async () => ({ messages: [{ id: 'x' }] }) });
  try {
    const f = fakes();
    keepTyping('919876543210', 'wamid.D', { read: f.read, send: f.send });
    await markRead('wamid.D');
    assert.equal(typingFor('919876543210')?.id, 'wamid.D');
    await sendText('919876543210', 'Here is your answer');
    assert.equal(typingFor('919876543210'), null);
    t.mock.timers.tick(60000);
    assert.equal(f.sent.length, 0);
  } finally { globalThis.fetch = real; }
});
