import test from 'node:test';
import assert from 'node:assert/strict';
import { audioPatch, addWorkDays } from '../lib/audioflow.js';

test('3 working days skip Sunday', () => {
  assert.equal(addWorkDays('2026-12-21', 3), '2026-12-24'); // Mon -> Thu
  assert.equal(addWorkDays('2026-12-24', 3), '2026-12-28'); // Thu -> Mon (Sun skipped)
  assert.equal(addWorkDays('2026-12-26', 1), '2026-12-28'); // Sat -> Mon
});
test('approving audio sets Video Due and moves the card into editing', () => {
  const s = audioPatch({ audio: 'Approved', status: '6.5- Ready to Edit' }, '2026-12-21');
  assert.equal(s['Audio Approved'].date.start, '2026-12-21');
  assert.equal(s['Video Due'].date.start, '2026-12-24');
  assert.equal(s.Status.select.name, '7- In Edit');
});
test('audio changes count a round, clear the dates once, and set the new audio date', () => {
  const s = audioPatch({ audio: 'Changes requested', revisions: 1, audioApproved: '2026-12-21', videoDue: '2026-12-24' }, '2026-12-22');
  assert.equal(s['Audio Revisions'].number, 2);
  assert.equal(s['Video Due'].date, null);
  assert.equal(s['New Audio Due'].date.start, '2026-12-23');
  assert.equal(s.Audio.select.name, 'Revising');
});
test('a revised audio sent again moves Audio Sent to today; approval then counts from its own day', () => {
  const s = audioPatch({ audio: 'Sent for approval', audioSent: '2026-12-20', newAudioDue: '2026-12-23', revisions: 1 }, '2026-12-23');
  assert.equal(s['Audio Sent'].date.start, '2026-12-23');
  assert.equal(s['New Audio Due'].date, null);
});
test('the video reaching Brad for approval stamps Video Delivered; nothing else changes on a settled card', () => {
  assert.equal(audioPatch({ status: '9- Approval Brand/Creator', videoDue: '2026-12-24' }, '2026-12-23')['Video Delivered'].date.start, '2026-12-23');
  assert.deepEqual(audioPatch({ audio: 'Approved', audioApproved: '2026-12-21', videoDue: '2026-12-24', status: '7- In Edit' }, '2026-12-22'), {});
});
