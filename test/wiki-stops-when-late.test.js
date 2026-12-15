// Bug hunter Dec 15: the heartbeat's Brand wiki step checked the clock once, then compiled up to six pages (a model
// call and one Notion DELETE per old block each). On the 17:34, 21:34 and 23:34 IST ticks it started at about 120 s and
// ran into the 250 s hard stop ("Stopped after 250s, stuck on: after Deal emails"), so Invoices and the rest of those
// ticks never ran. updateWiki now stops before the next page once the heartbeat is out of time.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { updateWiki } from '../lib/wiki.js';

const deal = (id, brand, at) => ({ id, brand, creator: 'Chris', stage: 'Script Sent', lastBrand: at, lastOur: at, created: at, finalRate: 0, memory: '', notes: '', billing: '' });
const deals = [deal('a', 'Teamily', '2026-12-15T10:00:00Z'), deal('b', 'Fotor', '2026-12-15T09:00:00Z'), deal('c', 'CodeRabbit', '2026-12-15T08:00:00Z')];
const page = 'WHO: a brand.\n' + 'x'.repeat(120);

test('the wiki stops before the next page once the heartbeat is out of time', async () => {
  let compiled = 0; const written = []; let out = false;
  const r = await updateWiki(deals, {
    late: () => out,
    rowsOf: async () => [],
    compileOf: async () => { compiled++; return page; },
    write: async (g) => { written.push(g.key); out = true; },
  });
  assert.equal(compiled, 1);
  assert.deepEqual(written, ['teamily']);
  assert.deepEqual(r.done, ['Teamily']);
  assert.equal(r.left, 2);
});

test('with time left, every changed brand up to the limit is compiled', async () => {
  let compiled = 0;
  const r = await updateWiki(deals, { late: () => false, rowsOf: async () => [], compileOf: async () => { compiled++; return page; }, write: async () => {} });
  assert.equal(compiled, 3);
  assert.equal(r.done.length, 3);
});
