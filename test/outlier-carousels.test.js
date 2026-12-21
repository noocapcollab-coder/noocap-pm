// Harsh, Dec 21: AI carousels (tools, GitHub repos, AI news) go on the Outliers board next to the reels.
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NOTION_TOKEN = 't';
process.env.OUTLIER_WORKER_URL = 'https://worker.test';
const cols = { Name: { type: 'title' }, Status: { type: 'select' }, 'Reel link': { type: 'url' }, Account: { type: 'rich_text' }, Views: { type: 'number' }, Score: { type: 'number' }, Likes: { type: 'number' }, Comments: { type: 'number' }, Shares: { type: 'number' }, Posted: { type: 'date' }, Thumbnail: { type: 'url' }, 'Content type': { type: 'select' }, 'Content angle': { type: 'rich_text' } };
const old = { id: 'a'.repeat(32), created_time: '2026-12-19T03:01:00Z', properties: { Name: { type: 'title', title: [] }, 'Reel link': { type: 'url', url: 'https://www.instagram.com/p/OLDONE/' } } };
let calls = [];
globalThis.fetch = async (url, o = {}) => {
  const u = String(url), body = o.body ? JSON.parse(o.body) : null;
  calls.push({ m: o.method || 'GET', u, body });
  let j = {};
  if (u.includes('worker.test') && !u.includes('key=good')) return { ok: false, status: 401, json: async () => ({}), text: async () => '', headers: { get: () => null } };
  if (u.includes('api.anthropic.com')) j = { usage: {}, content: [{ type: 'tool_use', input: { carousels: [{ n: 1, about_ai: true, title: '5 AI repos', why: 'Useful list', type: 'Value', angle: 'Show one repo' }, { n: 2, about_ai: false, title: 'Beach', why: 'x', type: 'Value', angle: 'x' }, { n: 1, about_ai: true, title: 'again', why: 'x', type: 'Value', angle: 'x' }] } }] };
  else if (u.includes('/query')) j = { results: [old], has_more: false };
  else if (u.includes('/data_sources/')) j = { properties: cols };
  return { ok: true, status: 200, json: async () => j, text: async () => '', headers: { get: () => null } };
};
const { default: handler } = await import('../api/outliers.js');
const post = async (body) => { calls = []; const r = { status(c) { this.code = c; return this; }, json(j) { this.j = j; return this; }, setHeader() {} }; await handler({ method: 'POST', headers: {}, body }, r); return r; };
const items = [{ code: 'OLDONE', caption: 'already there' }, { code: 'NEWAI', username: 'maker', caption: '5 GitHub repos', likes: 900, comments: 40, score: 3.1, posted_at: '2026-12-18T00:00:00Z', thumb: 'https://img.test/a.jpg' }, { code: 'BEACH', username: 'x', caption: 'holiday' }];

test('only new AI carousels are added, once, with their numbers', async () => {
  const r = await post({ action: 'carousels', key: 'good', items });
  assert.equal(r.code, 200, JSON.stringify(r.j));
  assert.deepEqual([r.j.added, r.j.checked], [1, 2]);
  const made = calls.filter((c) => c.m === 'POST' && c.u.endsWith('/pages'));
  assert.equal(made.length, 1);
  const p = made[0].body.properties;
  assert.equal(p['Reel link'].url, 'https://www.instagram.com/p/NEWAI/');
  assert.equal(p.Thumbnail.url, 'https://img.test/a.jpg');
  assert.equal(p.Format.select.name, 'Carousel');
  assert.equal(p.Status.select.name, 'New');
  assert.equal(p['Content type'].select.name, 'Value');
  assert.deepEqual([p.Score.number, p.Likes.number, p.Comments.number], [3.1, 900, 40]);
  assert.equal(p.Views, undefined);
});

test('a bad collector key is refused', async () => {
  assert.equal((await post({ action: 'carousels', key: 'bad', items })).code, 401);
  assert.ok(!calls.some((c) => c.u.includes('notion')));
});
