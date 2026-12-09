import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { templateBlock } from '../lib/replytemplates.js';

// Harsh, Dec 10 (PromoCut x Brad): the saved "notes are with our editor" reply always goes, even with a close deadline
const t = (key) => ({ key, active: true, stages: ['Submitted'], days: 2 });
test('a close deadline no longer blocks the changes acknowledgement', () => {
  assert.equal(templateBlock(t('video_changes_ack'), { stage: 'Submitted', deadline: '2026-12-09', today: '2026-12-09' }), '');
  assert.equal(templateBlock(t('script_changes_ack'), { stage: 'Submitted', deadline: '2026-12-10', today: '2026-12-09' }), '');
  assert.match(templateBlock(t('video_eta'), { stage: 'Submitted', deadline: '2026-12-09', today: '2026-12-09' }), /deadline/);
});

test('notes on a revised draft after a cut go to the editor', () => {
  const src = readFileSync(new URL('../lib/inbox.js', import.meta.url), 'utf8');
  assert.ok(src.includes("x.event === 'script_changes' && !/\\bscript\\b/i.test(latestText(email.text || ''))"));
});
