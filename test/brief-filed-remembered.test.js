import test from 'node:test';
import assert from 'node:assert/strict';
import { readFileSync } from 'node:fs';

// System check Dec 19 (ZeroPulp x Duncan): a first brief was filed on the card but never reached the deal's
// conversation, so the second reader held the brief_received_ack as "no brief yet" and Deal Memory kept a stale "We owe".
test('a filed brief is written into the deal conversation before the brief ack is drafted', () => {
  const src = readFileSync(new URL('../lib/inbox.js', import.meta.url), 'utf8');
  const filed = src.indexOf("const r = await fileBrief({ email, x, deals, allLinks, docText, usage, cost });");
  assert.ok(filed > 0);
  const remember = src.indexOf("if (bdm) await rememberEmail(bdm,", filed);
  const ack = src.indexOf("template: 'brief_received_ack'", filed);
  assert.ok(remember > filed, 'rememberEmail runs after fileBrief');
  assert.ok(ack > remember, 'and before the brief_received_ack');
});
