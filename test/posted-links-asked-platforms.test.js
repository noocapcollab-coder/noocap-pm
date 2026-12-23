import test from 'node:test';
import assert from 'node:assert/strict';
import { owedText, missingAskedLinks, hasAdCodes } from '../lib/linksask.js';

// Rule 121, KooKo AI x Valeri (Dec 23 night check): the brand asked for "all the post links (IG & TT & YT & FB) and the
// ad codes for Instagram, TikTok", and the links draft carried only TikTok and YouTube.
const memory = `AGREED: 1 Instagram Reel cross-posted to TikTok, YouTube and Facebook.

HISTORY: Dec 21 brand approved the video. Dec 23 the video went live.

BILLING: not yet

OPEN NOW: We owe: all the post links (IG & TT & YT & FB) and the ad codes for Instagram and TikTok, which the brand asked for after posting.`;
const links = 'https://www.tiktok.com/@valeridoesai/video/123\nhttps://youtube.com/shorts/abc';

test('KooKo: a links email holding only TikTok and YouTube is missing Instagram, Facebook and the ad codes', () => {
  assert.deepEqual(missingAskedLinks(owedText(memory, ''), links), ['Instagram link', 'Facebook link', 'ad codes']);
});

test('every platform and the codes on hand: nothing missing', () => {
  const all = `${links}\nhttps://www.instagram.com/reel/XYZ/\nhttps://www.facebook.com/reel/987\nInstagram ad code: AbCdEf123456789\nTikTok spark code: #Zm9vYmFyYmF6cXV4MTIzNDU2Nzg5MA==`;
  assert.deepEqual(missingAskedLinks(owedText(memory, ''), all), []);
});

test('no ask in OPEN NOW: the links email goes as before', () => {
  assert.deepEqual(missingAskedLinks(owedText('OPEN NOW: Waiting on brand: payment for INV-012.', ''), links), []);
  assert.deepEqual(missingAskedLinks(owedText('HISTORY: they asked for the IG post link and ad codes on Nov 2.\n\nOPEN NOW: nothing pending.', ''), links), []);
});

test('a bio or tracking link on Instagram is not an Instagram post link, and a brand-owed code check is not ours', () => {
  assert.deepEqual(missingAskedLinks('We owe: keep the bio link on Instagram for 30 days.', links), []);
  assert.deepEqual(missingAskedLinks('Waiting on brand: confirm the ad code works.', links), []);
});

test('the Next Action counts too, and Send With Invoice text can hold the codes', () => {
  assert.deepEqual(missingAskedLinks(owedText('', 'Waiting on us: send the posted links for TikTok and YouTube'), links), []);
  assert.ok(hasAdCodes('Instagram ad code: 18aBcD9eFgHiJk'));
  assert.ok(!hasAdCodes('they want the ad codes'));
});
