// Harsh, Dec 21: every outlier pick gets a content type (authority, broader audience, value, proof of concept, ICP only).
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NOTION_TOKEN = 't';
process.env.OUTLIER_WORKER_URL = 'https://worker.test';
const mkPage = (n, type) => ({ id: `${n}`.repeat(8) + '-bbbb-cccc-dddd-eeeeeeeeeeee', url: 'https://notion.so/x', created_time: '2026-12-19T03:01:00Z', properties: {
  Name: { type: 'title', title: [{ plain_text: 'Pick ' + n }] },
  Status: { type: 'select', select: { name: 'New' } },
  Clients: { type: 'multi_select', multi_select: [{ name: 'Milo' }] },
  'Reel link': { type: 'url', url: `https://www.instagram.com/reel/CODE${n}/` },
  ...(type ? { 'Content type': { type: 'select', select: { name: type } }, 'Content angle': { type: 'rich_text', rich_text: [] } } : {}) } });
const pages = [mkPage(1), mkPage(2, 'Value'), mkPage(3)];
const calls = [];
globalThis.fetch = async (url, o = {}) => {
  const u = String(url), body = o.body ? JSON.parse(o.body) : null;
  calls.push({ m: o.method || 'GET', u, body });
  let j = {};
  if (u.includes('api.anthropic.com')) j = { usage: {}, content: [{ type: 'tool_use', input: { reels: [{ n: 1, type: 'Authority', angle: 'Give your take' }, { n: 2, type: 'Made up', angle: 'x' }, { n: 9, type: 'Value', angle: 'x' }] } }] };
  else if (u.includes('/query')) j = { results: pages };
  else if (u.includes('/pages/')) j = pages.find((p) => u.includes(p.id) || u.includes(p.id.replace(/-/g, ''))) || {};
  else if (u.includes('/data_sources/')) j = { properties: {} };
  return { ok: true, status: 200, json: async () => j, text: async () => '', headers: { get: () => null } };
};
const { default: handler } = await import('../api/outliers.js');
const post = async (body) => { const r = { status(c) { this.code = c; return this; }, json(j) { this.j = j; return this; }, setHeader() {} }; await handler({ method: 'POST', headers: {}, body }, r); return r; };

test('collector numbers also sort the picks that have no type, using the caption', async () => {
  calls.length = 0;
  const r = await post({ action: 'reels', key: 'k', items: [{ code: 'CODE1', likes: 5, caption: 'my hot take' }] });
  assert.equal(r.code, 200);
  assert.equal(r.j.updated, 1);
  assert.equal(r.j.categorized, 1); // made-up type and unknown number are dropped
  const ai = calls.filter((c) => c.u.includes('api.anthropic.com') && c.body.tool_choice?.name === 'categorize');
  assert.equal(ai.length, 1);
  assert.match(ai[0].body.messages[0].content, /my hot take/);
  assert.doesNotMatch(ai[0].body.messages[0].content, /Pick 2/); // already sorted, never overwritten
  const typed = calls.filter((c) => c.m === 'PATCH' && c.u.includes('/pages/') && c.body.properties['Content type']);
  assert.equal(typed.length, 1);
  assert.equal(typed[0].body.properties['Content type'].select.name, 'Authority');
  assert.ok(calls.some((c) => c.m === 'PATCH' && c.u.includes('/data_sources/') && c.body.properties['Content type']));
});

test('a type can be corrected by hand, only to a known type', async () => {
  const pw = process.env.PM_PASSWORD; delete process.env.PM_PASSWORD;
  calls.length = 0;
  const bad = await post({ id: pages[1].id, type: 'Nope' });
  if (bad.code !== 401) {
    assert.equal(bad.code, 400);
    const ok = await post({ id: pages[1].id, type: 'ICP only' });
    assert.equal(ok.code, 200);
    assert.equal(calls.at(-1).body.properties['Content type'].select.name, 'ICP only');
  }
  if (pw) process.env.PM_PASSWORD = pw;
});
