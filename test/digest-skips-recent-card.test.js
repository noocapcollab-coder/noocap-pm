// System check Dec 3: the morning round-up re-sent a draft card Pratham had received five minutes earlier (rule 11).
import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

test('the morning round-up skips a draft card sent minutes earlier', async () => {
  const { cardedRecently } = await import('../lib/whatsapp.js');
  const now = Date.parse('2026-12-03T03:37:58Z');
  const st = { messages: [{ role: 'assistant', meta: 'draft', draft: 'gamut', at: '2026-12-03T03:32:13Z' }] };
  assert.equal(cardedRecently(st, 'gamut', now), true);
  assert.equal(cardedRecently(st, 'other', now), false);
  const src = fs.readFileSync(new URL('../lib/whatsapp.js', import.meta.url), 'utf8');
  assert.match(src, /sendDigest\(st, \{ skipRecent: true \}\)/);
  assert.match(src, /if \(skipRecent\) it\.cards = it\.waiting\.filter\(\(d\) => !cardedRecently\(st, d\.id\)\)/);
});
