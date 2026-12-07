import test from 'node:test';
import assert from 'node:assert/strict';
import { nextUp, SETTINGS } from '../lib/outreach.js';

// Harsh, Dec 7: David's first pitches never went out because due follow-ups always used the whole daily cap
test('half the daily cap is kept for first pitches', () => {
  const now = Date.parse('2026-12-07T15:00:00Z');
  const cs = [{ creator: 'Duncan', status: 'Running', followUps: [] }, { creator: 'David Iya', status: 'Running', followUps: [] }];
  const due = { id: 'due', creator: 'Duncan', status: 'Sent', lastSentAt: '2026-12-03T15:00:00Z' };
  const david = { id: 'david', creator: 'David Iya', status: 'Queued', created: '2026-12-04T12:00:00Z' };
  const half = Math.ceil(SETTINGS.dailyCap / 2);
  const sentToday = (n) => Array.from({ length: n }, (_, i) => ({ id: 'f' + i, creator: 'Duncan', status: 'Follow-up 2 sent', lastSentAt: '2026-12-07T14:0' + (i % 10) + ':00Z' }));
  assert.equal(nextUp(cs, [due, david, ...sentToday(half - 1)], now).row.id, 'due');
  assert.equal(nextUp(cs, [due, david, ...sentToday(half)], now).row.id, 'david');
  assert.equal(nextUp(cs, [due, ...sentToday(half)], now).row.id, 'due'); // no first pitch waiting: follow-ups use the rest
});
