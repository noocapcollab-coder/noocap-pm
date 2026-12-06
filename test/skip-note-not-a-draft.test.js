import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { heartbeatSummary } from '../lib/runs.js';

// Bug hunter, Dec 6: every heartbeat from 03:44 to 07:54 UTC wrote "Drafted 1: Revised script not sent, this version
// already went to the brand by hand on 2026-12-04: Squarespace × Duncan" to PM RUNS, though nothing was drafted. The
// heartbeat put its "not sent" notes into report.drafts, which the Runs page counts as drafts made. They are skips.
test('a revised script that is not sent is a skip, not a draft', () => {
  const src = readFileSync(new URL('../lib/heartbeat.js', import.meta.url), 'utf8');
  assert.doesNotMatch(src, /report\.drafts\.push\(`Revised script not sent/);
  assert.match(src, /revised script not sent, this version already went to the brand by hand/);
  assert.match(src, /revised script not sent, the card's script is unchanged since the last email/);
});

test('skips never show as "Drafted" on the Runs page', () => {
  const sum = heartbeatSummary({ drafts: [], skipped: ['Squarespace × Duncan: revised script not sent, this version already went to the brand by hand on 2026-12-04'], handed_to_harsh: [], errors: [] });
  assert.ok(!sum.did.some((l) => /^Drafted/.test(l)));
});
