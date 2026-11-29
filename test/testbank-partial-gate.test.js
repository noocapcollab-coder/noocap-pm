// Bug hunter, Nov 29: the gate run after lesson 8cc5aff ran out of time at 20 of 53 cases (33 skipped) and still counted
// as the gate for that lesson, so the skipped cases were never checked against it until the nightly run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gateReason, bankOrder, rowToCase, GATE_GAP_MIN } from '../lib/testbank.js';

const now = Date.parse('2026-11-29T12:00:00Z');
const ago = (m) => new Date(now - m * 60000).toISOString();

test('a gate run that skipped cases runs again after the lesson gap', () => {
  const last = { at: ago(GATE_GAP_MIN.lesson + 5), commit: '8cc5aff', lessonAt: '2026-11-29T10:08:00.000Z', partial: true };
  assert.equal(gateReason({ last, commit: '8cc5aff', lessonAt: last.lessonAt, now, emailChange: false }), 'lesson');
  assert.equal(gateReason({ last: { ...last, lessonAt: '' }, commit: '8cc5aff', lessonAt: '', now, emailChange: false }), 'commit');
  // not before the gap, and a complete run does not repeat
  assert.equal(gateReason({ last: { ...last, at: ago(30) }, commit: '8cc5aff', lessonAt: last.lessonAt, now, emailChange: false }), null);
  assert.equal(gateReason({ last: { ...last, partial: false }, commit: '8cc5aff', lessonAt: last.lessonAt, now, emailChange: false }), null);
});

test('the bank runs the least recently run cases first', () => {
  const row = (id, run) => ({ id: 'p' + id, created_time: '2026-11-01T00:00:00Z', properties: { Case: { type: 'title', title: [{ plain_text: id }] }, ...(run ? { 'Last Run': { date: { start: run } } } : {}) } });
  const cases = [row('a', '2026-11-29T10:47:00Z'), row('b', '2026-11-29T04:38:00Z'), row('c', ''), row('d', '2026-11-29T04:38:00Z')].map(rowToCase);
  assert.deepEqual(bankOrder(cases).map((c) => c.id), ['c', 'b', 'd', 'a']);
});
