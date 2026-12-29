// Trial reel winners (Harsh, Dec 28): which trial to push to the main feed
import test from 'node:test';
import assert from 'node:assert/strict';
import { judge, board, plan, pushAt, alertText, median, videoKey } from '../lib/trialwinners.js';

const NOW = Date.parse('2026-12-28T11:00:00Z');
const reel = (id, h, views, x = {}) => ({ id, at: new Date(NOW - h * 36e5).toISOString(), views, saves: 5, shares: 2, comments: 1, caption: x.caption || 'cap', url: 'https://www.instagram.com/reel/' + id, version: '', ...x });
const creator = (username, batches) => ({ accountId: 'A_' + username, username, name: username === 'duncanrogoff' ? 'Duncan' : username, batchList: batches.map((reels, i) => ({ title: 'Video ' + i, name: '', reels: reels.map((r) => ({ ...r, caption: 'video ' + i })) })) });
const one = (reels, u = 'duncanrogoff') => judge({ creators: [creator(u, [reels])] }, NOW);

test('approved numbers hold until the first monthly update', () => {
  assert.deepEqual(['duncanrogoff', 'lindsay.ai', 'valeridoesai', 'davidiya.co'].map((username) => pushAt({ username, batchList: [] }, NOW)), [2000, 1500, 3600, 4000]);
});

test('only the best hook of a video wins', () => {
  const j = one([reel('a', 40, 3311), reel('b', 38, 2953), reel('c', 41, 100)]);
  assert.deepEqual(j.winners.map((w) => w.reelId), ['a']);
  assert.equal(j.winners[0].hooks, 3);
});

test('waits for 24 hours unless it already has 10,000 views', () => {
  const j = one([reel('a', 10, 5000)]);
  assert.equal(j.winners.length, 0);
  assert.equal(j.testing[0].waiting, true);
  assert.equal(one([reel('a', 10, 12000)]).winners.length, 1);
});

test('below its number is testing, then nothing; an old pass is a past winner, never an alert', () => {
  assert.equal(one([reel('a', 60, 1885)], 'valeridoesai').testing[0].hoursLeft, 12);
  const late = one([reel('a', 90, 1885)], 'valeridoesai');
  assert.deepEqual([late.winners.length, late.testing.length, late.past.length], [0, 0, 0]);
  const old = one([reel('a', 500, 54603)]);
  assert.deepEqual([old.winners.length, old.past.length, old.kpis[0].won], [0, 1, 1]);
});

test('just posted reels with no numbers yet never win and never lower the usual views', () => {
  const j = one([reel('a', 2, 0, { pending: true })]);
  assert.equal(j.winners.length, 0);
  assert.equal(j.kpis[0].usual, 0);
});

test('one alert per winner: saved and alerted, pushed and skipped ones stay quiet', () => {
  const [w] = one([reel('a', 40, 3311)]).winners;
  const row = { key: w.key, reelId: 'a', status: 'Push now', alerted: true };
  assert.equal(plan([w], []).create.length, 1);
  assert.deepEqual(plan([w], [row]), { create: [], update: [], alert: [] });
  assert.equal(plan([w], [{ ...row, alerted: false }]).alert.length, 1, 'a failed alert is tried again');
  assert.equal(plan([w], [{ ...row, reelId: 'b' }]).update.length, 1, 'another hook took over');
  for (const status of ['Pushed', 'Skipped']) assert.deepEqual(plan([w], [{ ...row, reelId: 'b', status, alerted: false }]), { create: [], update: [], alert: [] });
});

test('the page shows views gained since the push, and pushed videos leave the other lists', () => {
  const data = { creators: [creator('duncanrogoff', [[reel('a', 40, 3311)]])] };
  const key = judge(data, NOW).winners[0].key;
  assert.equal(board(data, [], NOW).push.length, 1);
  const b = board(data, [{ key, reelId: 'a', status: 'Pushed', viewsAtPush: 3000, title: 'x', creator: 'Duncan' }], NOW);
  assert.equal(b.push.length, 0);
  assert.equal(b.pushed[0].gained, 311);
});

test('from February the number is 3x the usual views, never under the minimum', () => {
  const feb = Date.parse('2027-02-10T00:00:00Z');
  const make = (views) => creator('valeridoesai', Array.from({ length: 12 }, (_, i) => [reel('r' + i, 0, views, { at: new Date(Date.parse('2027-01-10T00:00:00Z') + i * 864e5).toISOString() })]));
  assert.equal(pushAt(make(1500), feb), 4500);
  assert.equal(pushAt(make(100), feb), 2000);
});

test('the alert carries the reel, its numbers and what to do', () => {
  const t = alertText(one([reel('a', 40, 3311)]).winners[0]);
  assert.match(t, /@Harsh/); assert.match(t, /3,311 views in 40 hours/); assert.match(t, /reel\/a/); assert.match(t, /Share to everyone/);
});

test('helpers', () => { assert.equal(median([3, 1, 2, 4]), 2.5); assert.notEqual(videoKey('A', { reels: [{ caption: 'x' }] }), videoKey('B', { reels: [{ caption: 'x' }] })); });

test('trials are read from Instagram posts only, past the first 10 pages', async () => {
  const { trialsData } = await import('../lib/trials.js');
  const real = globalThis.fetch, env = process.env.ZERNIO_API_KEY; process.env.ZERNIO_API_KEY = 'test';
  const asked = [];
  globalThis.fetch = async (u) => {
    const q = new URL(u); asked.push(q);
    const page = Number(q.searchParams.get('page')), published = q.pathname.endsWith('/posts') && q.searchParams.get('status') === 'published';
    const body = published ? { posts: page === 12 ? [{ _id: 'old', title: 'Duncan trial reel old', content: 'cap', platforms: [{ platform: 'instagram', isTrialReel: true, accountId: { _id: 'A' }, publishedAt: '2026-11-14T00:00:00Z' }] }] : [], pagination: { pages: 12 } }
      : q.pathname.endsWith('/accounts') ? { accounts: [{ _id: 'A', platform: 'instagram', username: 'duncanrogoff' }] } : q.pathname.endsWith('/profiles') ? { profiles: [] } : { posts: [] };
    return { ok: true, status: 200, text: async () => JSON.stringify(body) };
  };
  try {
    const d = await trialsData({ fresh: true });
    assert.equal(d.creators[0].reels, 1);
    assert.ok(asked.filter((q) => q.pathname.endsWith('/posts')).every((q) => q.searchParams.get('platform') === 'instagram'));
  } finally { globalThis.fetch = real; if (env === undefined) delete process.env.ZERNIO_API_KEY; else process.env.ZERNIO_API_KEY = env; }
});

test('Pushed on a saved winner is one quick write, never a full Zernio read (Dec 29)', async () => {
  const { setWinner } = await import('../lib/trialwinners.js');
  const real = globalThis.fetch; const sent = [];
  globalThis.fetch = async (u, o) => { sent.push([o.method, String(u), JSON.parse(o.body || '{}')]); return { ok: true, status: 200, json: async () => (o.method === 'POST' ? { results: [{ id: 'row1', properties: { 'Video Key': { type: 'rich_text', rich_text: [{ plain_text: 'k1' }] }, 'Views Found': { number: 2002 } } }] } : {}) }; };
  try {
    const r = await setWinner({ key: 'k1', status: 'Pushed', views: 2005, load: () => { throw new Error('Zernio must not be read'); } });
    assert.equal(r.atPush, 2005);
    assert.equal(sent.length, 2);
    assert.equal(sent[1][2].properties.Status.select.name, 'Pushed');
  } finally { globalThis.fetch = real; }
});
