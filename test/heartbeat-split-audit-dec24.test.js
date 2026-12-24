// Audit, Dec 24: invoices and lead follow-ups were skipped for weeks in runs marked OK, a dead TikTok login went unseen
// for 22 days, WhatsApp alerts failed silently, and the AI budget alerts counted from $30 when Anthropic stops near $10.
import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { PART_BUDGET, every15Tick, hourlyTailTick } from '../lib/heartbeat.js';
import { alwaysSkipped, brokenAccounts } from '../lib/watch.js';
import { wabaIdsIn, waitingText } from '../lib/whatsapp.js';
import { realLimit, stoppedAt, crossed } from '../lib/aispend.js';

const minutes = (path) => JSON.parse(readFileSync(new URL('../vercel.json', import.meta.url))).crons.find((c) => c.path === path).schedule.split(' ')[0].split(',').map(Number);

test('the two runs never overlap and each finishes before the 250 s stop', () => {
  const a = minutes('/api/tick'), b = minutes('/api/tick?part=after');
  for (const x of a) for (const y of b) assert.ok(Math.abs(x - y) >= 5);
  for (const p of Object.values(PART_BUDGET)) assert.ok(p.late < 215 && p.dealsCut < p.late);
});
test('the second run still gets a 30-minute slot twice an hour and the hourly slots once', () => {
  const b = minutes('/api/tick?part=after');
  assert.equal(b.filter(every15Tick).length, 2);
  assert.equal(b.filter(hourlyTailTick).length, 1);
  assert.equal(b.filter((m) => m < 10).length, 1);
});
test('a step skipped in every run is reported, the rotating deal emails are not', () => {
  const s = '✓ Invoices · 9ms\n✓ Out of time, next tick picks up: rest of the deal emails, Lead follow-ups, Brand pool · 0ms';
  assert.deepEqual(alwaysSkipped([{ steps: s }, { steps: s.replace(', Brand pool', '') }]), ['Lead follow-ups']);
  assert.deepEqual(alwaysSkipped([{ steps: s }, { steps: '✓ Invoices · 9ms' }]), []);
});
test("a rejected login is flagged even when Zernio still says it can post (David's TikTok)", () => {
  const out = brokenAccounts({ accounts: [
    { accountId: '1', platform: 'tiktok', username: 'davidiya.co', status: 'error', canPost: true, issues: ['Account inactive'] },
    { accountId: '2', platform: 'youtube', username: 'ok', status: 'healthy', canPost: true, issues: [] }] });
  assert.equal(out.length, 1); assert.match(out[0].text, /davidiya\.co/);
});
test('the WhatsApp account id comes only from a WhatsApp webhook', () => {
  assert.deepEqual(wabaIdsIn({ object: 'whatsapp_business_account', entry: [{ id: '102290129340398' }] }), ['102290129340398']);
  assert.deepEqual(wabaIdsIn({ object: 'page', entry: [{ id: '102290129340398' }] }), []);
  assert.match(waitingText('Harsh', 3, 'x'), /3 items waiting/);
});
test('alerts count from where Anthropic really stopped, until the limit is raised', () => {
  assert.equal(stoppedAt('75%, stopped at $9.84'), 9.84);
  assert.equal(realLimit(30, 9.84, 5), 9.84);
  assert.equal(realLimit(30, 9.84, 12), 30);
  assert.equal(realLimit(30, 0, 5), 30);
  assert.deepEqual(crossed(7, 7.5, 9.84), [75]);
});
