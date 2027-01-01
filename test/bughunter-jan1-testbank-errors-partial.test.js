// Bug hunter, Jan 1 2027 (12:40 IST run): the test bank gate after commit 6d61b44 logged 90/150 right with 60 cases
// errored and 0 skipped. Without "partial" in its row, lastGate() treated the commit as fully checked, so the 60 errored
// cases (never judged) were not run again for it until the nightly run.
import test from 'node:test';
import assert from 'node:assert/strict';
import { gatePartial, gateReason, GATE_GAP_MIN } from '../lib/testbank.js';

test('a gate run where many cases errored is partial', () => {
  assert.equal(gatePartial({ skipped: 0, errors: 60, total: 150 }), true);
  assert.equal(gatePartial({ skipped: 9, errors: 0, total: 140 }), true);
});

test('a gate run with a stray error or two is still complete', () => {
  assert.equal(gatePartial({ skipped: 0, errors: 0, total: 150 }), false);
  assert.equal(gatePartial({ skipped: 0, errors: 2, total: 95 }), false);
  assert.equal(gatePartial({ skipped: 0, errors: 5, total: 150 }), false);
});

test('such a run makes the gate run again after the lesson gap', () => {
  const now = Date.parse('2027-01-01T13:10:00Z');
  const at = new Date(now - (GATE_GAP_MIN.lesson + 1) * 60000).toISOString();
  const last = { at, commit: '6d61b44', lessonAt: '2026-12-31T19:46:00.000Z', partial: gatePartial({ skipped: 0, errors: 60, total: 150 }) };
  assert.equal(gateReason({ last, commit: '6d61b44', lessonAt: last.lessonAt, now, emailChange: false }), 'lesson');
});
