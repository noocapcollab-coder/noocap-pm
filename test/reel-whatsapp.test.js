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
      make: async (x) => { made.push(x); return x.link.endsWith('A/') ? { ok: true, title: 'FIVE REPOS' } : { ok: true, duplicate: true, title: 'OLD ONE' }; },
    });
    assert.deepEqual(made.map((m) => m.creator), ['Lindsay', 'Lindsay']);
    assert.deepEqual({ caption: made[0].caption, transcript: made[0].transcript, from: made[0].from }, { caption: 'cap', transcript: 'words', from: 'Pratham' });
    assert.equal(lines[0], '✅ Added to Lindsay\'s board: "FIVE REPOS" with the transcript');
    assert.equal(lines[1], '↩️ Already on Lindsay\'s board: "OLD ONE"');
  });
