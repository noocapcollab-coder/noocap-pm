import test from 'node:test';
import assert from 'node:assert/strict';
import { quietRow } from '../lib/editorloop.js';
import { stageOf } from '../lib/editornudge.js';

// Bug hunter, Dec 19: '5 Free GitHub Repos that replace paid softwares (1)' (Nicole, Prabal) has sat at Assigned since
// Oct 30 with a deleted video thread; since eec192c2 the loop read its thread every heartbeat and logged Discord 404.
const base = { title: '5 Free GitHub Repos that replace paid softwares (1)', creator: 'Nicole', editor: 'Prabal', status: 'Assigned', sponsored: false };

test('an old row left at Assigned is skipped before any Discord call', () => {
  const old = { ...base, created: '2026-10-30T07:00:00Z', assignedAt: '2026-10-30' };
  assert.equal(quietRow(old, stageOf(old)), true);
});

test('a started row still at Assigned is skipped too', () => {
  const realNow = Date.now; Date.now = () => Date.parse('2026-12-19T06:00:00Z');
  try {
    const started = { ...base, created: '2026-12-18T07:24:00Z', assignedAt: '2026-12-18', startedAt: '2026-12-18T10:00:00Z' };
    assert.equal(quietRow(started, stageOf(started)), true);
  } finally { Date.now = realNow; }
});

test('a fresh handover and rows in edit or changes are still worked', () => {
  const realNow = Date.now; Date.now = () => Date.parse('2026-12-18T10:24:00Z');
  try {
    const fresh = { ...base, created: '2026-12-18T07:24:00Z', assignedAt: '2026-12-18' };
    assert.equal(quietRow(fresh, stageOf(fresh)), false);
  } finally { Date.now = realNow; }
  const editing = { ...base, status: 'Manual editing', startedAt: '2026-12-18T10:00:00Z', created: '2026-12-18T07:24:00Z' };
  assert.equal(quietRow(editing, stageOf(editing)), false);
});
