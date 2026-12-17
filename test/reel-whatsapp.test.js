import test from 'node:test';
import assert from 'node:assert/strict';
import { reelLinks, onlyCreator, creatorIn, stickyCreator, waitingReels, addReels } from '../lib/reelwa.js';

const at = (msAgo) => new Date(Date.now() - msAgo).toISOString();

test('reel WhatsApp: finds reel links in what WhatsApp shares from Instagram', () => {
    assert.deepEqual(reelLinks('https://www.instagram.com/reel/Df58AHthJJJ/?igsh=MWx0 '), ['https://www.instagram.com/reel/Df58AHthJJJ/']);
    assert.deepEqual(reelLinks('lindsay https://instagram.com/reels/AbC_1-2 and https://www.instagram.com/p/XyZ/'), ['https://www.instagram.com/reel/AbC_1-2/', 'https://www.instagram.com/p/XyZ/']);
    assert.deepEqual(reelLinks('https://www.youtube.com/shorts/x'), []);
  });

test('reel WhatsApp: a message that is only a creator name sets the creator', () => {
    assert.equal(onlyCreator('Lindsay'), 'Lindsay');
    assert.equal(onlyCreator('for chris'), 'Chris');
    assert.equal(onlyCreator('valerie reels'), 'Valeri');
    assert.equal(onlyCreator('send the chris invoice to luma'), null);
    assert.equal(onlyCreator('ok'), null);
    assert.equal(creatorIn('lindsay and chris'), null);
  });

test('reel WhatsApp: the last name counts for 6 hours', () => {
    assert.equal(stickyCreator([{ meta: 'reel-creator', creator: 'Duncan', at: at(60e3) }]), 'Duncan');
    assert.equal(stickyCreator([{ meta: 'reel-creator', creator: 'Duncan', at: at(7 * 36e5) }]), null);
  });

test('reel WhatsApp: reels asked about are waiting until a name comes', () => {
    const asked = [{ meta: 'reel-ask', reels: ['https://www.instagram.com/reel/A/'], at: at(60e3) }];
    assert.deepEqual(waitingReels(asked), ['https://www.instagram.com/reel/A/']);
    assert.deepEqual(waitingReels([...asked, { meta: 'reel-done', at: at(1) }]), []);
  });

test('reel WhatsApp: makes a card per reel and says what happened', async () => {
    const made = [];
    const lines = await addReels('Lindsay', ['https://www.instagram.com/reel/A/', 'https://www.instagram.com/reel/B/'], 'Pratham', {
      read: async (l) => (l.endsWith('A/') ? { caption: 'cap', transcript: 'words' } : { caption: null, transcript: null, why: "the reel isn't among @x's recent posts" }),
      make: async (x) => { made.push(x); return x.link.endsWith('A/') ? { ok: true, title: 'FIVE REPOS', slot: '2026-12-18', kind: 'reel' } : { ok: true, duplicate: true, title: 'OLD ONE' }; },
    });
    assert.deepEqual(made.map((m) => m.creator), ['Lindsay', 'Lindsay']);
    assert.deepEqual({ caption: made[0].caption, transcript: made[0].transcript, from: made[0].from }, { caption: 'cap', transcript: 'words', from: 'Pratham' });
    assert.equal(lines[0], '✅ Filled Lindsay\'s NA reel slot for Fri 18 Dec: "FIVE REPOS" with the transcript');
    assert.equal(lines[1], '↩️ Already on Lindsay\'s board: "OLD ONE"');
  });

import { kindOf, isPlaceholder, pickSlot } from '../lib/reelintake.js';
test('reel intake: a reel fills the next NA slot of its kind (Harsh, Dec 16)', () => {
  assert.equal(kindOf('https://www.instagram.com/p/DgAbc/'), 'carousel');
  assert.equal(kindOf('https://www.instagram.com/reel/DgAbc/'), 'reel');
  assert.ok(isPlaceholder(' NA ') && isPlaceholder('n/a') && !isPlaceholder('NANO BANANA'));
  const slots = [{ id: 'past', date: '2026-12-15' }, { id: 'sat', date: '2026-12-19' }, { id: 'fri', date: '2026-12-18' }, { id: 'none', date: null }];
  assert.equal(pickSlot(slots, '2026-12-16').id, 'fri');
  assert.equal(pickSlot([{ id: 'past', date: '2026-12-15' }, { id: 'none', date: null }], '2026-12-16').id, 'none');
  assert.equal(pickSlot([{ id: 'past', date: '2026-12-15' }], '2026-12-16'), null);
});

import { freeDay } from '../lib/reelintake.js';
test('reel intake: with no NA slot left, a new card goes on the first free day of next week (Harsh, Dec 17)', () => {
  // Thu Dec 17: next week starts Sun Dec 20, but Sundays are skipped (Harsh, Dec 18), so Mon Dec 21 is first
  assert.equal(freeDay({}, '2026-12-17'), '2026-12-21');
  assert.equal(freeDay({ '2026-12-21': 1 }, '2026-12-17'), '2026-12-22');
  const fullWeek = Object.fromEntries(['21', '22', '23', '24', '25', '26'].map((d) => [`2026-12-${d}`, 1]));
  assert.equal(freeDay(fullWeek, '2026-12-17'), '2026-12-28', 'a full Mon-Sat moves to the next Monday, never Sun Dec 27');
  // on a Sunday, next week starts the following Sunday, so its Monday
  assert.equal(freeDay({}, '2026-12-20'), '2026-12-28');
  // every day full for 4 weeks: the least busy Monday-Saturday, never a Sunday
  const all = {}; for (let i = 0; i < 28; i++) all[new Date(Date.parse('2026-12-20') + i * 864e5).toISOString().slice(0, 10)] = 2;
  all['2026-12-23'] = 1;
  assert.equal(freeDay(all, '2026-12-17'), '2026-12-23');
  for (let i = 0; i < 28; i++) assert.notEqual(new Date(`${freeDay({}, `2026-12-${String(10 + (i % 18)).padStart(2, '0')}`)}T00:00:00Z`).getUTCDay(), 0);
});

import { shortcodeOf } from '../lib/reelintake.js';
test('reel intake: a /p/ link is filed by what the post really is, and the same post is one card (Harsh, Dec 17)', async () => {
  assert.equal(shortcodeOf('https://www.instagram.com/p/DgswaiZB3As/?igsh=x'), 'DgswaiZB3As');
  assert.equal(shortcodeOf('https://www.instagram.com/reel/DgswaiZB3As/'), 'DgswaiZB3As');
  const made = [];
  const make = async (x) => { made.push(x); return { ok: true, title: 'T', kind: x.kind || 'carousel', newDay: '2026-12-20' }; };
  await addReels('Lindsay', ['https://www.instagram.com/p/VID/'], 'Pratham', { read: async () => ({ media: 'video', transcript: 'words' }), make });
  await addReels('Lindsay', ['https://www.instagram.com/p/CAR/'], 'Pratham', { read: async () => ({ media: 'carousel', transcript: null }), make });
  assert.deepEqual(made.map((m) => m.kind), ['reel', 'carousel']);
});

// Harsh, Dec 17: overlapping bursts sent the same Suleiman reel through two runs ("Filled" then "Already on" for it)
test('claims: only the first run to claim a link handles it, and claimed links count as taken', async () => {
  const { takenLinks, claimOwner } = await import('../lib/reelwa.js');
  const now = Date.parse('2026-12-17T13:35:00Z');
  const L = 'https://www.instagram.com/reel/DhBgnd7ubKM/';
  const msgs = [
    { meta: 'reel-claim', claim: 'b', links: [L], at: '2026-12-17T13:34:10Z' },
    { meta: 'reel-claim', claim: 'a', links: [L, 'https://www.instagram.com/reel/X/'], at: '2026-12-17T13:34:09Z' },
    { meta: 'reel-claim', claim: 'old', links: ['https://www.instagram.com/reel/Y/'], at: '2026-12-17T13:00:00Z' },
  ];
  assert.equal(claimOwner(msgs, L, now), 'a');
  assert.equal(claimOwner(msgs, 'https://www.instagram.com/reel/X/', now), 'a');
  const t = takenLinks(msgs, now);
  assert.ok(t.has(L));
  assert.ok(!t.has('https://www.instagram.com/reel/Y/'), 'a claim older than 15 minutes has lapsed');
});

test('addReels says nothing for a reel another run filled minutes ago', async () => {
  const { addReels } = await import('../lib/reelwa.js');
  const lines = await addReels('Suleiman', ['https://www.instagram.com/reel/Dg_E7vMSAIe/'], 'Pratham', {
    read: async () => ({ media: 'video', transcript: 'x' }),
    make: async () => ({ ok: true, duplicate: true, recent: true, title: 'DEVELOPER CLONES OPENAI SKYDIVE' }),
  });
  assert.deepEqual(lines, []);
  const old = await addReels('Suleiman', ['https://www.instagram.com/reel/Dg_E7vMSAIe/'], 'Pratham', {
    read: async () => ({ media: 'video', transcript: 'x' }),
    make: async () => ({ ok: true, duplicate: true, recent: false, title: 'T' }),
  });
  assert.match(old[0], /Already on Suleiman's board/);
});

test('takenLinks is per creator, and a finished claim is no longer in flight', async () => {
  const { takenLinks } = await import('../lib/reelwa.js');
  const now = Date.parse('2026-12-17T13:40:00Z');
  const M = 'https://www.instagram.com/reel/MOTION/';
  const msgs = [
    { meta: 'reel-claim', claim: 'a', links: [M], creator: 'David', at: '2026-12-17T13:30:00Z' },
    { meta: 'reel-done', links: [M], creator: 'David', at: '2026-12-17T13:31:00Z' },
  ];
  assert.ok(takenLinks(msgs, now, 'David').has(M));
  assert.ok(!takenLinks(msgs, now, 'Suleiman').has(M), 'the same reel can still go to another creator');
  assert.ok(!takenLinks(msgs, now, 'David', { claimsOnly: true }).has(M), 'done, so not in flight');
  const inflight = [{ meta: 'reel-claim', claim: 'b', links: [M], creator: 'David', at: '2026-12-17T13:39:00Z' }];
  assert.ok(takenLinks(inflight, now, 'David', { claimsOnly: true }).has(M));
});

test('typeFilterFor uses only options the board has (David and Suleiman have no CAROUSEL)', async () => {
  const { typeFilterFor } = await import('../lib/reelintake.js');
  const david = ['Type', { type: 'multi_select', multi_select: { options: [{ name: 'PERSONAL' }, { name: 'SPONSOR' }, { name: 'TRIALS' }, { name: 'REPOST' }] } }];
  assert.deepEqual(typeFilterFor(david, 'reel'), [{ property: 'Type', multi_select: { contains: 'PERSONAL' } }, { property: 'Type', multi_select: { does_not_contain: 'REPOST' } }]);
  assert.equal(typeFilterFor(david, 'carousel'), null);
  const lindsay = ['Type', { type: 'multi_select', multi_select: { options: [{ name: 'PERSONAL' }, { name: 'CAROUSEL' }, { name: 'REPOST' }] } }];
  assert.equal(typeFilterFor(lindsay, 'reel').length, 3);
  const chris = ['TYPE', { type: 'select', select: { options: [{ name: 'PERSONAL' }] } }];
  assert.deepEqual(typeFilterFor(chris, 'reel'), [{ property: 'TYPE', select: { equals: 'PERSONAL' } }]);
});
