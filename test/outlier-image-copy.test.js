// Harsh, Dec 21: the first slide / cover stays on the Outliers board after Instagram's link expires.
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NOTION_TOKEN = 't';
process.env.OUTLIER_WORKER_URL = 'https://worker.test';
const mk = (n, thumb, kept) => ({ id: `${n}`.repeat(32), created_time: '2026-12-19T03:01:00Z', properties: { Name: { type: 'title', title: [] }, 'Content type': { type: 'select', select: { name: 'Value' } }, Thumbnail: { type: 'url', url: thumb }, 'Image copy': { type: 'files', files: kept ? [{ type: 'file', file: { url: kept } }] : [] } } });
const pages = [mk(1, 'https://x.cdninstagram.com/a.jpg'), mk(2, 'https://x.cdninstagram.com/b.jpg', 'https://notion.test/kept.jpg'), mk(3, 'https://x.cdninstagram.com/dead.jpg'), mk(4, 'https://evil.test/a.jpg')];
let calls = [];
globalThis.fetch = async (url, o = {}) => {
  const u = String(url); calls.push({ m: o.method || 'GET', u, body: typeof o.body === 'string' ? JSON.parse(o.body) : o.body });
  let j = {}, ok = true, type = 'application/json';
  if (u.includes('cdninstagram')) { ok = !u.includes('dead'); type = ok ? 'image/jpeg' : 'text/plain'; }
  else if (u.endsWith('/file_uploads')) j = { id: 'up1' };
  else if (u.includes('/query')) j = { results: pages };
  else if (u.includes('/data_sources/')) j = { properties: { Name: { type: 'title' }, Thumbnail: { type: 'url' } } };
  return { ok, status: ok ? 200 : 403, json: async () => j, text: async () => '', arrayBuffer: async () => new ArrayBuffer(4), headers: { get: (h) => (h === 'content-type' ? type : null) } };
};
const { default: handler } = await import('../api/outliers.js');
const call = async (method, body) => { calls = []; const r = { status(c) { this.code = c; return this; }, json(j) { this.j = j; return this; }, setHeader() {} }; await handler({ method, headers: {}, body }, r); return r; };

test('copies images that have no copy yet, and a dead link does not stop the rest', async () => {
  const r = await call('POST', { action: 'reels', key: 'k', items: [] });
  assert.equal(r.code, 200, JSON.stringify(r.j));
  assert.deepEqual([r.j.imagesKept, r.j.imagesFailed], [1, 2]);
  const set = calls.filter((c) => c.m === 'PATCH' && c.u.includes('/pages/'));
  assert.equal(set.length, 1);
  assert.ok(set[0].u.includes(pages[0].id));
  assert.equal(set[0].body.properties['Image copy'].files[0].file_upload.id, 'up1');
  assert.ok(!calls.some((c) => c.u.includes('evil.test')));
});

test('the board shows the kept copy before the Instagram link', async () => {
  const r = await call('GET');
  assert.equal(r.j.inbox[1].thumb, 'https://notion.test/kept.jpg');
  assert.equal(r.j.inbox[0].thumb, 'https://x.cdninstagram.com/a.jpg');
});
