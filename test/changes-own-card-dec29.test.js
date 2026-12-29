import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { changesCard } from '../lib/inbox.js';
import { platformsAsked, newPlatforms } from '../lib/platforms.js';

test('change notes move the card of the video they are about, not the deal\'s first video (Runway x Chris)', () => {
  const deal = { linkedVideo: 'https://www.notion.so/41b508e99dda814dbc98cd2aa2c91bf4' };
  assert.deepEqual(changesCard({ videoId: '43a508e99dda8154a83ee77c840a2011' }, deal), { url: 'https://www.notion.so/43a508e99dda8154a83ee77c840a2011', own: true });
  assert.deepEqual(changesCard({ videoId: '' }, deal), { url: deal.linkedVideo, own: false });
  assert.equal(changesCard(null, {}).url, null);
  assert.doesNotMatch(readFileSync(new URL('../lib/inbox.js', import.meta.url), 'utf8'), /setVideoStatus\(deal\.linkedVideo, 8\)/);
});

test('the platforms a brand asks us to post on', () => {
  assert.deepEqual(platformsAsked("For Video 1, please post it on TikTok, Facebook and YouTube Shorts tomorrow if it isn't there yet, and send us the links and the TikTok Spark code."), ['TikTok', 'YouTube Shorts', 'Facebook']);
  assert.deepEqual(platformsAsked('Could you cross-post the reel to TikTok?'), ['TikTok']);
  assert.deepEqual(platformsAsked("Video 1 isn't on TikTok yet. Could you please post it there too, along with Facebook and YouTube Shorts, and send us the TikTok ad code?"), ['TikTok', 'YouTube Shorts', 'Facebook']);
  for (const t of ['Tag @runwayapp on Instagram and @runwayml on TikTok.', 'Please share the TikTok ad code.', 'Please do not post it on TikTok yet.', 'What would the rate be to also post on TikTok?', 'Please send the live link once posted.', 'Post it today and tag us on TikTok.']) assert.deepEqual(platformsAsked(t), [], t);
});

test('only platforms the deal lacks are added', () => {
  assert.deepEqual(newPlatforms(['Instagram'], ['TikTok', 'YouTube Shorts', 'Facebook']), ['TikTok', 'YouTube Shorts', 'Facebook']);
  assert.deepEqual(newPlatforms(['Instagram', 'YouTube'], ['YouTube Shorts']), []);
  assert.deepEqual(newPlatforms([], ['TikTok']), []);
  assert.deepEqual(newPlatforms(['All platforms'], ['TikTok']), []);
});
