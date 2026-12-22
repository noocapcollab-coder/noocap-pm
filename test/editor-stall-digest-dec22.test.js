// System check, Dec 22 afternoon: one editor's untouched videos are one message, never one ping per video
import test from 'node:test';
import assert from 'node:assert/strict';
import { stallDigest } from '../lib/editorloop.js';

test("several videos one editor hasn't started become one message", () => {
  const now = Date.parse('2026-12-22T09:00:00Z');
  const mk = (title, goLive, editor = 'Prabal') => ({ row: { title, creator: 'Duncan', editor, goLive, assignedAt: '2026-12-21T00:00:00Z' }, askAt: '2026-12-22T05:35:00Z' });
  const msgs = stallDigest([mk('TRIALS A', '2026-12-23'), mk('TRIALS B', '2026-12-22'), mk('TRIALS C', '2026-12-23'), mk('Solo', '2026-12-24', 'Sumith')], now);
  assert.equal(msgs.length, 2);
  const prabal = msgs.find((m) => /Prabal/.test(m.title));
  assert.match(prabal.title, /3 videos/);
  assert.match(prabal.lines[0], /TRIALS B/);
  assert.match(msgs.find((m) => /Solo/.test(m.title)).title, /Sumith hasn't started it/);
});
