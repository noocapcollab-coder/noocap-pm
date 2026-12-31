// Bug hunter Dec 31 (rule 128, Renoise x Chris, Dec 28): Helen's last two fixes came on the agreed Dec 28 go-live day and
// the auto-sent video_changes_ack promised the revised cut "within 1 to 2 working days". The lesson had no code guard.
import test from 'node:test';
import assert from 'node:assert/strict';
import { templateBlock, goLiveTooSoon, GO_LIVE_HOLD } from '../lib/replytemplates.js';

const ack = { key: 'video_changes_ack', active: true, stages: ['Approved', 'Posted', 'Script Approved', 'Script Sent'], days: 2 };
const base = { stage: 'Script Approved', deadline: '', today: '2026-12-28', sentRecently: false };

test('a changes ack on the go-live day is blocked (Renoise x Chris, Dec 28)', () => {
  const why = templateBlock(ack, { ...base, goLive: '2026-12-28' });
  assert.ok(why.startsWith(GO_LIVE_HOLD), why);
  assert.match(why, /today/);
});

test('a changes ack the day before the go-live is blocked', () => {
  assert.match(templateBlock(ack, { ...base, goLive: '2026-12-29' }), /tomorrow/);
});

test('a revision ETA on the go-live day is blocked too', () => {
  assert.ok(goLiveTooSoon('revision_eta', '2026-12-28', '2026-12-28'));
});

test('a go-live two or more days away, or none, still gets the ack', () => {
  assert.equal(templateBlock(ack, { ...base, goLive: '2026-12-30' }), '');
  assert.equal(templateBlock(ack, { ...base, goLive: '' }), '');
});

test('a past go-live (stale card date) never blocks, and other templates are untouched', () => {
  assert.equal(goLiveTooSoon('video_changes_ack', '2026-12-20', '2026-12-28'), '');
  assert.equal(goLiveTooSoon('script_changes_ack', '2026-12-28', '2026-12-28'), '');
});
