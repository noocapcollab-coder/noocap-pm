import test from 'node:test';
import assert from 'node:assert/strict';
import { decideReply, pricesOk, mailFor, latest, sendReply, draftFor, holdReason, slips } from '../lib/outreachreply.js';
// Harsh, Dec 31: answer brands from the outreach Gmail with prices learned from past deals, close, tag noocapcollab
const V = { list: 1000, pref: 700, floor: 600 }, D = { list: 1800, pref: 1600, floor: 1200 };
const x = (o) => ({ intent: 'offers_price', our_prices_usd: [], offer_usd: null, videos: 1, long_form: false, needs_person: null, ...o });
test('first price, middle once, then hold', () => {
  assert.deepEqual([decideReply(x({ intent: 'asks_rate' }), V)].map((d) => [d.action, d.price])[0], ['quote', 1000]);
  const c = decideReply(x({ our_prices_usd: [1800], offer_usd: 1200 }), D); assert.equal(c.action, 'counter'); assert.equal(c.price, 1500);
  assert.equal(decideReply(x({ our_prices_usd: [1800, 1500], offer_usd: 1000 }), D).action, 'hold');
  assert.equal(decideReply(x({ our_prices_usd: [1800, 1500], offer_usd: 1300 }), D).action, 'close');
  assert.equal(decideReply(x({ our_prices_usd: [1000], offer_usd: 200 }), V).needs, true);
});
test('never counters under the lowest price', () => {
  for (const o of [400, 500, 650, 800]) { const d = decideReply(x({ our_prices_usd: [1000], offer_usd: o }), V); assert.ok(d.price >= 600, `${o} -> ${d.price}`); }
});
test('close only on a real price; no rate card, long form and affiliate never get a made-up price', () => {
  assert.deepEqual([decideReply(x({ intent: 'accepts', our_prices_usd: [1000] }), V)].map((d) => [d.action, d.price, d.needs])[0], ['close', 1000, false]);
  assert.equal(decideReply(x({ intent: 'accepts' }), V).action, 'answer');
  assert.equal(decideReply(x({ intent: 'asks_rate' }), null).action, 'ask');
  assert.equal(decideReply(x({ intent: 'asks_rate', long_form: true }), D).price, undefined);
  assert.equal(decideReply(x({ intent: 'affiliate_only' }), V).action, 'pass');
  assert.equal(decideReply(x({ intent: 'selling_to_us', offer_usd: 700 }), D).action, 'none');
});
test('a wrong dollar figure is never offered as ready', () => {
  assert.ok(pricesOk('It is $1,000 for one video.', { action: 'quote', price: 1000 }));
  assert.ok(!pricesOk('It is $900.', { action: 'quote', price: 1000 }));
  assert.ok(!pricesOk('It is $1,000, or $1.5k with ads.', { action: 'quote', price: 1000 }));
  assert.ok(!pricesOk('Happy to help.', { action: 'quote', price: 1000 }));
});
const M = [{ id: 'a', from: 'Harsh Koli <harshkoli201@gmail.com>', to: 'jo@b.com', cc: '', subject: 'V x B', date: 'Wed, 30 Dec 2026 10:00:00 +0000', messageId: '<1@g.com>', text: 'Pitch' },
  { id: 'b', from: 'Jo <jo@b.com>', to: 'harshkoli201@gmail.com', cc: 'amy@b.com', subject: 'Re: V x B', date: 'Thu, 31 Dec 2026 10:00:00 +0000', messageId: '<2@b.com>', text: 'Deal!\n\nOn Wed, Dec 30, 2026 at 3:30 PM Harsh Koli\n<harshkoli201@gmail.com> wrote:\n> Pitch' }];
test('closing copies noocapcollab in with the thread; other replies do not', () => {
  const m = mailFor({}, 'Great, $1,000 works.', M, { close: true });
  assert.equal(m.to, 'jo@b.com'); assert.equal(m.cc, 'amy@b.com, noocapcollab@gmail.com'); assert.equal(m.inReplyTo, '<2@b.com>'); assert.match(m.text, /> Pitch/);
  assert.doesNotMatch(mailFor({}, 'Hello', M, { close: false }).cc, /noocap/);
  assert.equal(latest(M[1].text), 'Deal!');
});
test('no double send, no send over a newer message, no unfilled price', async () => {
  const sent = []; const g = (msgs) => async (b) => { if (b.action === 'send') { sent.push(b); return { ok: true }; } return { ok: true, messages: msgs }; };
  const t = (msgs) => ({ gmail: g(msgs), buildMime: () => 'raw', toHtml: (s) => s, from: 'x' });
  const row = { id: 'r', threadId: 't', lastReplyId: 'b', draftKind: 'quote' };
  await assert.rejects(sendReply(t([M[1], { ...M[0], id: 'c', date: 'Thu, 31 Dec 2026 11:00:00 +0000' }]), row, 'A reply that is long enough'), /already answered/);
  await assert.rejects(sendReply(t([...M, { ...M[1], id: 'd', date: 'Thu, 31 Dec 2026 12:00:00 +0000' }]), row, 'A reply that is long enough'), /wrote again/);
  await assert.rejects(sendReply(t(M), row, 'The price is [PRICE] for one'), /PRICE/);
  assert.equal(sent.length, 0);
});
test('the same brand message is drafted once', async () => {
  assert.equal((await draftFor(async () => ({ ok: true, messages: M }), { id: 'r', threadId: 't', lastReplyId: 'b' })).skipped, 'already drafted');
});
test('a fixed price is held, not countered at the same number (David, $800)', () => {
  const F = { list: 800, pref: 800, floor: 800 };
  assert.equal(decideReply(x({ intent: 'asks_rate' }), F).price, 800);
  const d = decideReply(x({ our_prices_usd: [800], offer_usd: 600 }), F); assert.equal(d.action, 'hold'); assert.equal(d.price, 800); assert.equal(d.needs, true);
});
// Harsh, Dec 31: "keep send don't ask for my approval"
test('answers go out alone; only what cannot be finished waits', () => {
  const D2 = { list: 2000, pref: 1600, floor: 1200 }, ok = 'Hi Jo,\n\nThe rate is $2,000 for one video.\n\nThanks,\nHarsh';
  assert.equal(holdReason(decideReply(x({ intent: 'asks_rate' }), D2), ok, M), '');
  assert.equal(holdReason(decideReply(x({ our_prices_usd: [2000, 1500], offer_usd: 900 }), D2), ok, M), '');
  assert.equal(holdReason(decideReply(x({ intent: 'asks_rate', needs_person: 'media kit' }), D2), ok, M), '');
  assert.ok(holdReason(decideReply(x({ intent: 'asks_rate' }), null), 'It is [PRICE] for one', M));
  assert.ok(holdReason(decideReply(x({ intent: 'accepts' }), D2), ok, M));
  assert.ok(holdReason(decideReply(x({ intent: 'accepts', our_prices_usd: [900] }), D2), ok, M));
  assert.ok(holdReason({}, 'Please see https://evil.example/pay for details', M));
  assert.equal(holdReason({}, 'Our team at noocapcollab@gmail.com is on the thread', M), '');
});
test('never Harsh as someone else, never invented clients or dates (first drafts, Dec 31)', () => {
  assert.ok(slips('Hi,\n\nI will check with Harsh on that.\n\nThanks,\nHarsh'));
  assert.ok(slips('He has worked with a few software and CRM tools recently.'));
  assert.ok(slips('Duncan is available in January.'));
  assert.ok(slips('I took a look, and read through the brief.') );
  assert.equal(slips('Hi Jo,\n\nThe rate is $1,000 for one video. Does that work for your budget?\n\nThanks,\nHarsh'), '');
});
