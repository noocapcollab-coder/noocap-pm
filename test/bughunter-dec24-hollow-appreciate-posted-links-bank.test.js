// Bug hunter, Dec 24 (12:40 IST run).
// 1. Test bank luma-lindsay-invoice-forwarded-nov28 was BROKEN at 03:56 UTC on "Hi Upendra, That sounds great and we
//    appreciate the update on the payment status. Best, Lindsay's Team": hollowReply knew "That sounds great, and thanks
//    for the update" but not "and we appreciate the update", so the hourly reply check would draft a reply that says
//    nothing (rules 77 and 98). A real update after the same opening still counts as content.
// 2. kooko-valeri-partial-links-dec23 has never passed: the bank asked the writer for a Posted links email on a deal
//    that holds no links, though the heartbeat drafts one only when links exist and holds it while any platform or ad
//    code the brand asked for is missing (missingAskedLinks, 982b9825). heartbeatSkip now mirrors that.
import test from 'node:test';
import assert from 'node:assert/strict';
import { hollowReply } from '../lib/unanswered.js';
import { heartbeatSkip } from '../lib/testbank.js';

test('hollowReply: "That sounds great and we appreciate the update" is only a pleasantry', () => {
  assert.equal(hollowReply("Hi Upendra,\n\nThat sounds great and we appreciate the update on the payment status.\n\nBest,\nLindsay's Team"), true);
  assert.equal(hollowReply("Hi Upendra,<br /><br />That sounds great, and we really appreciate your update.<br /><br />Best,<br />Lindsay's Team"), true);
  assert.equal(hollowReply("Hi Upendra,\n\nThat sounds great and we appreciate the update. The Story screenshot is attached.\n\nBest,\nLindsay's Team"), false);
  assert.equal(hollowReply("Hi Upendra,\n\nThat sounds great and we appreciate the update, could you confirm the Net 30 date?\n\nBest,\nLindsay's Team"), false);
});

const sophia = 'Hi dear, The video is good to go! Bio link: https://kooko.onelink.me/E5uI/ow838xlb Please post the video on your Instagram, TikTok, and YouTube and Facebook channels. After you post, please send us: 1. All the post links (IG & TT & YT & FB) 2. The ad codes for Instagram, TikTok. Best, Sophia';

test('heartbeatSkip: no Posted links email on a deal with no links', () => {
  assert.match(heartbeatSkip({ email: { text: sophia }, deal: { brand: 'KooKo AI', creator: 'Valeri' }, expect: { kind: 'Posted links' } }), /no posted links/);
});

test('heartbeatSkip: Posted links held while an asked platform or the ad codes are missing', () => {
  const two = 'https://www.tiktok.com/@valeridoesai/video/7722469106150034727\nhttps://www.youtube.com/watch?v=0HuGzq-hLuQ';
  assert.match(heartbeatSkip({ email: { text: sophia }, deal: { brand: 'KooKo AI', creator: 'Valeri', postedLinks: two }, expect: { kind: 'Posted links' } }), /missingAskedLinks/);
});

test('heartbeatSkip: Posted links written when every asked link and the ad codes are there', () => {
  const all = 'https://www.instagram.com/reel/abc/\nhttps://www.tiktok.com/@v/video/1\nhttps://www.youtube.com/watch?v=x\nhttps://www.facebook.com/reel/1\nAd code: #AbCdEfGhIjKlMnOpQrStUvWx=';
  assert.equal(heartbeatSkip({ email: { text: sophia }, deal: { brand: 'KooKo AI', creator: 'Valeri', postedLinks: all }, expect: { kind: 'Posted links' } }), '');
});
