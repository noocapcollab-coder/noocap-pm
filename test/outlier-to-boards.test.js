// Harsh, Dec 27: approving an outlier puts it on the REELS board of each creator it's tagged for.
import test from 'node:test';
import assert from 'node:assert/strict';

process.env.NOTION_TOKEN = 't';
const page = (props) => ({ id: 'a'.repeat(32), url: 'https://notion.so/pick', created_time: '2026-12-19T03:01:00Z', properties: {
  Name: { type: 'title', title: [{ plain_text: 'Pick' }] },
  Status: { type: 'select', select: { name: 'New' } },
  'Reel link': { type: 'url', url: 'https://www.instagram.com/reel/ABC123/' },
  'Funnel notes': { type: 'rich_text', rich_text: [{ plain_text: 'Duncan TOF: remix it\nMilo MOF: walkthrough' }] },
  ...props } });
let current = page({});
const patches = [];
globalThis.fetch = async (url, o = {}) => {
  const u = String(url), body = o.body ? JSON.parse(o.body) : null;
  if ((o.method || 'GET') === 'PATCH') patches.push({ u, body });
  const j = u.includes('/pages/') ? current : { properties: {} };
  return { ok: true, status: 200, json: async () => j, text: async () => '', headers: { get: () => null } };
};
const { boardTargets, _sendToBoards } = await import('../api/outliers.js');

test('targets come from the funnel tags, else the Worker clients; unknown names are skipped', () => {
  assert.deepEqual(boardTargets({ funnel: [{ creator: 'Duncan', stage: 'TOF', how: 'remix' }, { creator: 'Nobody', stage: 'TOF', how: 'x' }] }).map((t) => t.creator), ['Duncan']);
  assert.match(boardTargets({ funnel: [{ creator: 'Duncan', stage: 'MOF', how: 'build it' }] })[0].note, /Duncan, middle of funnel\. build it/);
  assert.deepEqual(boardTargets({ funnel: [], clients: ['Chris', 'Chris', 'Zed'] }).map((t) => t.creator), ['Chris']);
});

test('approve reads the reel once, makes a card per creator and records where it landed', async () => {
  const reads = [], made = [];
  const r = await _sendToBoards(current.id, {
    read: async (l) => { reads.push(l); return { caption: 'cap', transcript: 'words' }; },
    make: async (a) => { made.push(a); return { ok: true, url: `https://notion.so/${a.creator}`, slot: '2026-12-29' }; },
  });
  assert.equal(reads.length, 1);
  assert.deepEqual(made.map((m) => m.creator), ['Duncan', 'Milo']);
  assert.equal(made[0].transcript, 'words'); assert.equal(made[0].kind, 'reel'); assert.match(made[0].note, /top of funnel/);
  assert.equal(r.added.length, 2); assert.equal(r.transcript, true);
  const rec = patches.find((p) => p.u.includes('/pages/') && p.body?.properties?.['On boards']);
  assert.equal(rec.body.properties['On boards'].rich_text[0].text.content, 'Duncan: https://notion.so/Duncan\nMilo: https://notion.so/Milo');
});

test('approving again skips creators it is already on; carousels are not transcribed', async () => {
  current = page({ Format: { type: 'select', select: { name: 'Carousel' } }, 'On boards': { type: 'rich_text', rich_text: [{ plain_text: 'Duncan: https://notion.so/Duncan' }] } });
  const reads = [], made = [];
  await _sendToBoards(current.id, { read: async (l) => { reads.push(l); return {}; }, make: async (a) => { made.push(a); return { ok: true, url: 'u' }; } });
  assert.equal(reads.length, 0);
  assert.deepEqual(made.map((m) => [m.creator, m.kind]), [['Milo', 'carousel']]);
});
