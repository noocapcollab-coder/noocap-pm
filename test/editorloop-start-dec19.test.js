import test from 'node:test';
import assert from 'node:assert/strict';
import { decide, startEscalation, sinceOf } from '../lib/editorloop.js';
import { stageOf } from '../lib/editornudge.js';

const empty = { replies: [], ask: null, eta: null, checklist: null };
// Fri Dec 18 2026 12:54 IST assignment, go-live Sat Dec 19 (Lindsay, Prabal)
const assigned = Date.parse('2026-12-18T07:24:00Z');
const row = { title: 'TURN ANY WEBSITE INTO API FOR AGENTS', creator: 'Lindsay', editor: 'PRABAL', status: 'Assigned', created: '2026-12-18T07:24:00Z', assignedAt: '2026-12-18', goLive: '2026-12-19', sponsored: false };

test('Dec 19: an assigned video nobody started gets asked about in its thread', () => {
  const s = stageOf(row);
  assert.equal(s.stage, 'start');
  const realNow = Date.now; Date.now = () => assigned + 3 * 36e5; // fresh-handover window uses the clock
  try {
    assert.ok(Number.isFinite(sinceOf(row, s)));
    const d = decide({ row, s, st: empty, now: assigned + 3 * 36e5 });
    assert.equal(d?.type, 'ask');
    assert.match(d.text, /isn't started yet/);
  } finally { Date.now = realNow; }
});
test('Harsh hears once the ask went unanswered 2 working hours before a go-live today/tomorrow', () => {
  const askAt = Date.parse('2026-12-18T09:30:00Z');
  const st = { ...empty, ask: { timestamp: new Date(askAt).toISOString() } };
  assert.equal(startEscalation({ row, st, now: askAt + 36e5 }), false);
  assert.equal(startEscalation({ row, st, now: askAt + 2.5 * 36e5 }), true);
  assert.equal(startEscalation({ row: { ...row, sponsored: true }, st, now: askAt + 3 * 36e5 }), false);
  assert.equal(startEscalation({ row: { ...row, goLive: '2026-12-25' }, st, now: askAt + 3 * 36e5 }), false);
});
test('an old row left at Assigned stays quiet', () => {
  const old = { ...row, created: '2026-12-01T07:00:00Z', assignedAt: '2026-12-01' };
  assert.ok(Number.isNaN(sinceOf(old, stageOf(old))));
});

test('started (Started At set) means no start nudge, even if the status still says Assigned', () => {
  const started = { ...row, startedAt: '2026-12-18T10:00:00Z' };
  const realNow = Date.now; Date.now = () => assigned + 5 * 36e5;
  try { assert.ok(Number.isNaN(sinceOf(started, stageOf(started)))); } finally { Date.now = realNow; }
  assert.equal(startEscalation({ row: started, st: { ...empty, ask: { timestamp: '2026-12-18T09:00:00Z' } }, now: Date.parse('2026-12-18T13:00:00Z') }), false);
});
