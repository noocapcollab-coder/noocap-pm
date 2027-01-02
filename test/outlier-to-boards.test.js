// Harsh, Dec 27: the Worker puts approved picks on the client's REELS board with the link only; HQ adds the transcript.
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NOTION_TOKEN = 't';
const rt = (s) => [{ plain_text: s, text: { content: s } }];
const pick = { id: 'a'.repeat(32), url: 'https://notion.so/pick', created_time: '2026-12-27T03:01:00Z', properties: {
  Name: { type: 'title', title: rt('5 Claude skills') }, Status: { type: 'select', select: { name: 'Approved' } },
  'Reel link': { type: 'url', url: 'https://www.instagram.com/p/DhVffo3H2aa/' }, For: { type: 'multi_select', multi_select: [{ name: 'Chris' }] } } };
const card = { id: 'c'.repeat(32), url: 'https://notion.so/card', last_edited_time: '2026-12-27T04:00:00Z', properties: {
  Name: { type: 'title', title: [] }, 'Ref Video': { type: 'url', url: null } } };
const other = { id: 'd'.repeat(32), url: 'https://notion.so/other', properties: { Name: { type: 'title', title: rt('Other') } } };
let cardBlocks = [{ type: 'paragraph', paragraph: { rich_text: rt('Reference reel: https://www.instagram.com/p/DhVffo3H2aa/') } }, { type: 'paragraph', paragraph: { rich_text: rt('From the outlier scraper: @ashokreddyai, 6,342 views') } }];
const calls = [];
globalThis.fetch = async (url, o = {}) => {
  const u = String(url), m = o.method || 'GET', body = o.body ? JSON.parse(o.body) : null;
  calls.push({ m, u, body });
  let j = {};
  if (u.includes('api.anthropic.com')) j = { usage: {}, content: [{ type: 'text', text: '5 CLAUDE SKILLS FOR VISUALS' }] };
  else if (u.includes('439508e9') && u.includes('/query')) j = { results: [pick] };
  else if (u.includes('/query')) j = { results: [other, card] };
  else if (u.includes(`/blocks/${card.id}/children`) && m === 'GET') j = { results: cardBlocks };
  else if (u.includes('/blocks/') && m === 'GET') j = { results: [] };
  else if (u.includes(`/pages/${pick.id}`)) j = pick;
  return { ok: true, status: 200, json: async () => j, text: async () => '', headers: { get: () => null } };
};
const { boardTargets, transcribeApproved } = await import('../api/outliers.js');

test('the boards are the Worker clients, else the funnel creators', () => {
  assert.deepEqual(boardTargets({ clients: ['Chris', 'Zed'], funnel: [{ creator: 'Duncan' }] }), ['Chris']);
  assert.deepEqual(boardTargets({ clients: [], funnel: [{ creator: 'Duncan' }, { creator: 'Duncan' }] }), ['Duncan']);
});

test("finds the Worker's card, adds the transcript, title and ref link, and records it once", async () => {
  const reads = [];
  const out = await transcribeApproved({ read: async (l) => { reads.push(l); return { caption: 'cap', transcript: 'the words' }; } });
  assert.equal(reads.length, 1);
  assert.equal(out.filled.length, 1); assert.equal(out.filled[0].transcript, true);
  const add = calls.find((c) => c.m === 'PATCH' && c.u.includes(`/blocks/${card.id}/children`));
  assert.ok(JSON.stringify(add.body).includes('TRANSCRIPT') && JSON.stringify(add.body).includes('the words'));
  const props = calls.find((c) => c.m === 'PATCH' && c.u.endsWith(`/pages/${card.id}`)).body.properties;
  assert.equal(props.Name.title[0].text.content, '5 CLAUDE SKILLS FOR VISUALS');
  assert.equal(props['Ref Video'].url, 'https://www.instagram.com/p/DhVffo3H2aa/');
  const rec = calls.find((c) => c.m === 'PATCH' && c.u.endsWith(`/pages/${pick.id}`)).body.properties['On boards'];
  assert.equal(rec.rich_text[0].text.content, 'Chris: https://notion.so/card');
  // Recorded on the pick: the next run leaves it alone
  pick.properties['On boards'] = { type: 'rich_text', rich_text: rt('Chris: https://notion.so/card') };
  calls.length = 0;
  const again = await transcribeApproved({ read: async () => { throw new Error('should not read'); } });
  assert.equal(again.filled.length, 0);
  assert.ok(!calls.some((c) => c.m === 'PATCH'));
});

test('no Worker card yet: waits, makes nothing', async () => {
  delete pick.properties['On boards'];
  cardBlocks = [{ type: 'paragraph', paragraph: { rich_text: rt('Some other card') } }];
  calls.length = 0;
  const out = await transcribeApproved({ read: async () => ({}) });
  assert.deepEqual(out.waiting, [{ title: '5 Claude skills', creator: 'Chris' }]);
  assert.ok(!calls.some((c) => c.m === 'POST' && c.u.endsWith('/pages')));
  assert.ok(!calls.some((c) => c.m === 'PATCH'));
});

test('the scheduler gets in with its own key, without the dashboard password (Jan 2: every run was a 401)', async () => {
  const H = (await import('../api/outliers.js')).default;
  process.env.CRON_SECRET = 'c'.repeat(20); const old = process.env.PM_PASSWORD; process.env.PM_PASSWORD = 'pw-for-test';
  const run = async (authorization) => { let code; const res = { setHeader() {}, status(c) { code = c; return this; }, json() { return this; } }; await H({ method: 'GET', query: { cron: 'transcribe' }, headers: { authorization } }, res); return code; };
  assert.equal(await run(`Bearer ${'c'.repeat(20)}`), 200);
  assert.equal(await run('Bearer wrong'), 401);
  assert.equal(await run(undefined), 401);
  if (old === undefined) delete process.env.PM_PASSWORD; else process.env.PM_PASSWORD = old;
});

test('a dated idea moves to 3- Transcript once transcribed, an undated one or one being edited stays', async () => {
  const text = [{ type: 'paragraph', paragraph: { rich_text: rt('Reference reel: https://www.instagram.com/p/DhVffo3H2aa/') } }, { type: 'paragraph', paragraph: { rich_text: rt('From the outlier scraper: @x') } }];
  const base = { ...card.properties };
  for (const [date, status, want] of [['2027-01-09', '1- Idea Assigned', '3- Transcript'], [null, '1- Idea Assigned', undefined], ['2027-01-09', '7- In Edit', undefined]]) {
    delete pick.properties['On boards']; cardBlocks = text; calls.length = 0;
    card.properties = { ...base, 'POST DATE': { type: 'date', date: date ? { start: date } : null }, Status: { type: 'status', status: { name: status } } };
    await transcribeApproved({ read: async () => ({ caption: 'c', transcript: 'words' }) });
    const p = calls.find((c) => c.m === 'PATCH' && c.u.endsWith(`/pages/${card.id}`)).body.properties;
    assert.equal(p.Status?.status?.name, want);
  }
  card.properties = base;
});
