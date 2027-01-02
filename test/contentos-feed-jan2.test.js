import test from 'node:test';
import assert from 'node:assert/strict';
import { feedAllowed, paidByMonth, feedPost } from '../lib/contentosfeed.js';
// Harsh, Jan 2: Duncan's monthly views, followers and revenue in Content OS
test('only the right secret opens the feed, and an unset one never does', () => {
  const k = 'a'.repeat(40);
  assert.equal(feedAllowed(k, k), true); assert.equal(feedAllowed('b'.repeat(40), k), false);
  assert.equal(feedAllowed('', ''), false); assert.equal(feedAllowed('', undefined), false); assert.equal(feedAllowed('short', 'short'), false);
});
test('money counts in the month it arrived; unpaid never counts and undated is kept apart', () => {
  assert.deepEqual(paidByMonth([{ paid: true, amount: 1700, paidDate: '2026-12-03' }, { paid: true, amount: 1600, paidDate: '2026-12-23' }, { paid: false, amount: 1200, paidDate: '' }, { paid: true, amount: 1000, paidDate: '' }]), { months: { '2026-12': 3300 }, undated: 1000 });
});
test('a post carries its link, first line and numbers', () => {
  const p = feedPost({ _id: 'x', platform: 'tiktok', content: '\nHello\nmore', publishedAt: '2026-12-01T00:00:00Z', platformPostUrl: 'https://t/1', analytics: { views: 5 } });
  assert.equal(p.title, 'Hello'); assert.equal(p.views, 5); assert.equal(p.url, 'https://t/1');
});
