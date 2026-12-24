// Bug hunter Dec 24 night: the gate run at 18:09 UTC was killed at 300 s while writing 50+ results back to Notion, before
// it had logged its verdict, so the commit's test bank result was lost and its PM RUNS row stayed "Running".
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';
import { writeBackRoom, WRITE_BACK_MARGIN_MS, FN_LIMIT_MS } from '../lib/testbank.js';

test('write-back stops before the function limit', () => {
  const t0 = 1_000_000;
  assert.equal(writeBackRoom(t0, t0 + 200_000), true);
  assert.equal(writeBackRoom(t0, t0 + FN_LIMIT_MS - WRITE_BACK_MARGIN_MS), false);
  assert.equal(writeBackRoom(t0, t0 + 290_000), false);
});

test('the verdict is logged before any result is written back', () => {
  const src = readFileSync(new URL('../lib/testbank.js', import.meta.url), 'utf8');
  const body = src.slice(src.indexOf('export async function runBank'), src.indexOf('export const WRITE_BACK_MARGIN_MS'));
  const logAt = body.indexOf('await log({');
  const patchAt = body.indexOf("'Last Result'");
  assert.ok(logAt > 0 && patchAt > logAt, 'log() comes before the Last Result write-back');
  assert.match(body.slice(patchAt - 400, patchAt), /writeBackRoom\(started\)/);
});
