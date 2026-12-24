// Fotor x Duncan, Dec 24: the card said Posted after Instagram alone; the PayPal invoice said "bank transfer".
import test from 'node:test';
import assert from 'node:assert/strict';
import { missingPlatforms, pickPosts, gateStep, WAIT_H } from '../lib/postgate.js';
import { payMethodName } from '../lib/invoiceguard.js';
const IG = 'https://www.instagram.com/reel/DhA948CjHay/', TT = 'https://www.tiktok.com/@duncanrogoff/video/7722850034588437774', YT = 'https://www.youtube.com/shorts/fWX9p6bFPsw';
const deal = { deliverables: '1 dedicated video published on Instagram Reels, TikTok, and YouTube' };

test('Instagram alone is not posted; all three are', () => {
  assert.deepEqual(missingPlatforms(deal, IG), ['TikTok', 'YouTube']);
  assert.deepEqual(missingPlatforms(deal, `${IG}\n${TT}\n${YT}`), []);
  assert.deepEqual(missingPlatforms(deal, 'https://drive.google.com/file/d/134/view'), ['Instagram', 'TikTok', 'YouTube']);
});
test('Post On counts only when the deal names no platform', () => {
  assert.deepEqual(missingPlatforms({ deliverables: '1 dedicated video' }, IG, ['Instagram', 'TikTok', 'YouTube Shorts']), ['TikTok', 'YouTube']);
  assert.deepEqual(missingPlatforms({ deliverables: '1 Instagram Reel' }, IG, ['Instagram', 'TikTok']), []);
});
test('a post naming the brand is picked, two on one platform are not guessed between, old and trial ones are ignored', () => {
  const since = Date.parse('2026-12-14');
  const p = (url, at, text = 'It is called Fotor Agent', trial = false) => ({ url, at, text, trial });
  assert.deepEqual(pickPosts([p(TT, '2026-12-24'), p(YT, '2026-12-01')], { brand: 'Fotor', since, missing: ['TikTok', 'YouTube'] }), { found: [TT], unclear: [] });
  assert.deepEqual(pickPosts([p(TT, '2026-12-24'), p(TT + '1', '2026-12-24')], { brand: 'Fotor', since, missing: ['TikTok'] }).found, []);
  assert.deepEqual(pickPosts([p(TT, '2026-12-24', 'Claude skills'), p(TT + '1', '2026-12-24', 'Fotor', true)], { brand: 'Fotor', since, missing: ['TikTok'] }).found, []);
});
test('the card waits, goes back once, and a person\'s second Posted stands', () => {
  const now = Date.now(), ago = (h) => new Date(now - h * 36e5).toISOString(), missing = ['TikTok'];
  assert.equal(gateStep({ missing: [], now }), 'pass');
  assert.equal(gateStep({ missing, now }), 'start');
  assert.equal(gateStep({ missing, rows: [{ event: 'Posted check started: x', at: ago(1) }], now }), 'wait');
  assert.equal(gateStep({ missing, rows: [{ event: 'Posted check started: x', at: ago(WAIT_H + 0.1) }], now }), 'back');
  assert.equal(gateStep({ missing, rows: [{ event: 'Posted check started: x', at: ago(9) }, { event: 'Posted check sent back: x', at: ago(6) }], now }), 'pass');
});
test('the invoice names the method that is really on file', () => {
  assert.equal(payMethodName({ 'PayPal Email': 'a@b.co' }), 'PayPal');
  assert.equal(payMethodName({ 'Account Number / IBAN': '123', 'Bank Name': 'X' }), 'bank transfer');
  assert.equal(payMethodName({ 'Account Number / IBAN': '123', 'PayPal Email': 'a@b.co' }), 'bank transfer or PayPal');
});
