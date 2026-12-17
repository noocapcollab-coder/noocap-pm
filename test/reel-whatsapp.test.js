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
  // Thu Dec 17: next week starts Sun Dec 20
  assert.equal(freeDay({}, '2026-12-17'), '2026-12-20');
  assert.equal(freeDay({ '2026-12-20': 1, '2026-12-21': 1 }, '2026-12-17'), '2026-12-22');
  const fullWeek = Object.fromEntries(['20', '21', '22', '23', '24', '25', '26'].map((d) => [`2026-12-${d}`, 1]));
  assert.equal(freeDay(fullWeek, '2026-12-17'), '2026-12-27');
  // on a Sunday, next week is the following Sunday
  assert.equal(freeDay({}, '2026-12-20'), '2026-12-27');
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
