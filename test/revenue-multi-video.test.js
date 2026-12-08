import test from 'node:test';
import assert from 'node:assert/strict';
import { videoCount, spreadDeal } from '../lib/revenue.js';

test('video count from the deal deliverables', () => {
  assert.equal(videoCount('3 short-form videos (signed contract, GrowMaxValue agency)'), 3);
  assert.equal(videoCount('2x Instagram Reels'), 2);
  assert.equal(videoCount('two dedicated videos'), 2);
  assert.equal(videoCount('1x Instagram Reel + 30 days of Partnership Ads usage rights'), 1);
  assert.equal(videoCount('Reel + Story repost'), 1);
  assert.equal(videoCount(''), 1);
});

test('a $3,000 deal for three videos shows $1,000 on each card (CapCut × Chris, Dec 8)', () => {
  const deal = { id: 'd1', rate: 3000 };
  const videos = [
    { title: 'CapCut × Chris', creator: 'Chris', date: '2026-11-19', amount: 3000, amountFrom: 'deal', deal },
    { title: 'CapCut × Chris (2)', creator: 'Chris', date: '2026-11-23', amount: null },
    { title: 'CapCut × Chris (3)', creator: 'Chris', date: '2026-12-15', amount: null },
    { title: 'CapCut x ChatGPT', creator: 'Chris', date: '2026-11-01', amount: 800, deal: { id: 'other' } },
    { title: 'CapCut × Lindsay (2)', creator: 'Lindsay', amount: null },
  ];
  spreadDeal(videos, { id: 'd1', rate: 3000, count: 3, brand: 'capcut', stage: 'Invoiced' });
  assert.deepEqual(videos.map((v) => v.amount), [1000, 1000, 1000, 800, null]);
  assert.equal(videos[1].deal, deal);
});

test('an amount typed on a revenue row is never overwritten', () => {
  const deal = { id: 'd1' };
  const videos = [
    { title: 'CapCut × Chris', creator: 'Chris', amount: 1000, deal },
    { title: 'CapCut × Chris (2)', creator: 'Chris', amount: null },
  ];
  spreadDeal(videos, { id: 'd1', rate: 2000, count: 2, brand: 'capcut', stage: 'Paid' });
  assert.deepEqual(videos.map((v) => v.amount), [1000, 1000]);
  assert.ok(videos.every((v) => v.paid));
});

test('a one-video deal is left alone', () => {
  const videos = [{ title: 'Emergent', creator: 'Chris', amount: 1400, amountFrom: 'deal', deal: { id: 'e' } }, { title: 'Emergent (2)', creator: 'Chris', amount: null }];
  spreadDeal(videos, { id: 'e', rate: 1400, count: 1, brand: 'emergent' });
  assert.deepEqual(videos.map((v) => v.amount), [1400, null]);
});
