// Harsh, Dec 24: every outlier is tagged with the creators it suits and the funnel stage (NOOCAP Funnel Playbook).
import test from 'node:test';
import assert from 'node:assert/strict';
import { CREATORS, funnelBrief } from '../lib/creatorfunnels.js';

process.env.NOTION_TOKEN = 't';
process.env.OUTLIER_WORKER_URL = 'https://worker.test';
const mk = (n, notes) => ({ id: `${n}`.repeat(32), created_time: '2026-12-19T03:01:00Z', properties: {
  Name: { type: 'title', title: [{ plain_text: 'Pick ' + n }] }, 'Content type': { type: 'select', select: { name: 'Value' } },
  'Reel link': { type: 'url', url: `https://www.instagram.com/reel/CODE${n}/` },
  ...(notes !== undefined ? { 'Funnel notes': { type: 'rich_text', rich_text: notes ? [{ plain_text: notes }] : [] } } : {}) } });
const pages = [mk(1), mk(2, 'Duncan TOF: already done'), mk(3)];
let calls = [];
globalThis.fetch = async (url, o = {}) => {
  const u = String(url), body = o.body ? JSON.parse(o.body) : null;
  calls.push({ m: o.method || 'GET', u, body });
  let j = {};
  if (u.includes('api.anthropic.com')) j = { usage: {}, content: [{ type: 'tool_use', input: { posts: [
    { n: 1, fits: [{ creator: 'Duncan', stage: 'MOF', how: 'Build it live' }, { creator: 'Nobody', stage: 'TOF', how: 'x' }, { creator: 'Duncan', stage: 'TOF', how: 'dupe' }, { creator: 'Lindsay', stage: 'XOF', how: 'x' }] },
    { n: 2, fits: [] }] } }] };
  else if (u.includes('/query')) j = { results: pages };
  else if (u.includes('/data_sources/')) j = { properties: {} };
  return { ok: true, status: 200, json: async () => j, text: async () => '', headers: { get: () => null } };
};
const { default: handler } = await import('../api/outliers.js');
const call = async (method, body) => { calls = []; const r = { status(c) { this.code = c; return this; }, json(j) { this.j = j; return this; }, setHeader() {} }; await handler({ method, headers: {}, body }, r); return r; };

test('the playbook covers every creator and all three stages', () => {
  assert.deepEqual(CREATORS.map((c) => c.name), ['Duncan', 'David', 'Lindsay', 'Valeri', 'Suleiman', 'Chris', 'Milo']);
  for (const c of CREATORS) for (const s of ['TOF', 'MOF', 'BOF']) assert.ok(c[s], `${c.name} ${s}`);
  assert.match(funnelBrief(), /Claude Code Club/);
  for (const c of CREATORS) if (c.name !== 'Suleiman') assert.ok(c.worksForThem, `${c.name} account study`);
  assert.match(funnelBrief(), /What already works on their own account/);
});

test('untagged picks get creator and stage; bad answers are dropped; a no-fit pick is marked', async () => {
  const r = await call('POST', { action: 'categorize' });
  assert.equal(r.code, 200, JSON.stringify(r.j));
  assert.equal(r.j.funnelTagged, 2);
  const ai = calls.filter((c) => c.u.includes('api.anthropic.com'));
  assert.equal(ai.length, 1);
  assert.doesNotMatch(ai[0].body.messages[0].content, /Pick 2/);
  const set = calls.filter((c) => c.m === 'PATCH' && c.u.includes('/pages/'));
  const first = set.find((c) => c.u.includes(pages[0].id)).body.properties;
  assert.deepEqual(first.Funnel.multi_select, [{ name: 'Duncan · MOF' }]);
  assert.equal(first['Funnel notes'].rich_text[0].text.content, 'Duncan MOF: Build it live');
  assert.equal(set.find((c) => c.u.includes(pages[2].id)).body.properties['Funnel notes'].rich_text[0].text.content, 'No creator fit');
});

test('the board reads funnel notes back', async () => {
  const r = await call('GET');
  assert.deepEqual(r.j.inbox[1].funnel, [{ creator: 'Duncan', stage: 'TOF', how: 'already done' }]);
  assert.equal(r.j.inbox[0].funnel, null);
  assert.ok(r.j.creators.includes('Milo'));
});
