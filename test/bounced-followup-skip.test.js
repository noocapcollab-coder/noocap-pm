// System check Dec 10 (Flova AI x Duncan): follow-ups 8 and 9 went to xieyuchen@flova.ai after it bounced on Dec 7.
import test from 'node:test';
import assert from 'node:assert/strict';
import { bouncedSinceBrand } from '../lib/heartbeat.js';
import { parseBounce } from '../lib/watch.js';

test('a bounce after the brand last wrote stops the follow-up', () => {
  assert.equal(bouncedSinceBrand('2026-12-07T06:06:00.000Z', '2026-11-02T07:44:00.000Z'), true);
  assert.equal(bouncedSinceBrand('2026-12-07T06:06:00.000Z', null), true);
});
test('the brand writing after the bounce, or no bounce, lets the follow-up go', () => {
  assert.equal(bouncedSinceBrand('2026-12-07T06:06:00.000Z', '2026-12-08T09:00:00.000Z'), false);
  assert.equal(bouncedSinceBrand(undefined, '2026-11-02T07:44:00.000Z'), false);
});
test('the bounce names the address that failed', () => {
  assert.deepEqual(parseBounce("Address not found\nYour message wasn't delivered to xieyuchen@flova.ai because the address couldn't be found.\n---------- Original message ----------\nFrom: noocapcollab@gmail.com").addrs, ['xieyuchen@flova.ai']);
});
