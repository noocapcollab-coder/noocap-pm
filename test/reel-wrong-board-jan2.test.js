import test from 'node:test';
import assert from 'node:assert/strict';
import { creatorSwitch, groupReels, missedLinks, reelContext, claimsFiled, fileReels } from '../lib/reelwa.js';
import { readCardBlocks } from '../lib/reelintake.js';

const L = (c) => `https://www.instagram.com/p/${c}/`;
const at = (s) => new Date(Date.parse('2027-01-02T11:47:00Z') + s * 1000).toISOString();
const NOW = Date.parse('2027-01-02T11:55:00Z');

test('"All of it added?" + "Now lindsay" switches the board and leaves the question to answer (Pratham, Jan 2)', () => {
  assert.deepEqual(creatorSwitch('All of it added?\n\nNow lindsay'), { creator: 'Lindsay', rest: 'All of it added?' });
  for (const t of ['Now lindsay', 'next lindsay', 'these are for Lindsay', 'ok now lindsay carousels', 'now add in lindsay dashboard']) assert.equal(creatorSwitch(t)?.creator, 'Lindsay', t);
  for (const t of ['We have already have carsouel boards in lindsay dashboard / calendar', 'did lindsay pay?', 'lindsay?', 'send the chris invoice to luma', 'All of it added?', 'ok']) assert.equal(creatorSwitch(t), null, t);
});

test('two names in one burst each take their own links', () => {
  assert.deepEqual(groupReels(`Chris\n${L('A1')}\nNow lindsay\n${L('B1')}\n${L('B2')}`, 'Duncan').map((g) => [g.creator, g.links]), [['Chris', [L('A1')]], ['Lindsay', [L('B1'), L('B2')]]]);
  assert.deepEqual(groupReels(`${L('A1')}\nchris\n${L('B1')}\nlindsay`, null).map((g) => [g.creator, g.links]).sort(), [['Chris', [L('A1')]], ['Lindsay', [L('B1')]]]);
  assert.deepEqual(groupReels(L('A1'), 'Chris'), [{ creator: 'Chris', links: [L('A1')], named: false }]);
  assert.deepEqual(groupReels(`${L('A1')} lindsay`, 'Chris'), [{ creator: 'Lindsay', links: [L('A1')], named: true }]);
});

test('a link that fell out of a fast row is picked up by the next run, other messages are not', () => {
  const u = (content, s, x = {}) => ({ role: 'user', content, at: at(s), ...x });
  const msgs = [u(L('OLD'), 1), { role: 'assistant', meta: 'reel-creator', creator: 'Lindsay', at: at(20) },
    u(L('DgLfPczI6B6'), 86), u(L('Dgzf5s3ocJA'), 91), u(`here is the live link ${L('LIVE')}`, 95), u(L('SWIPE'), 96, { swipe: true }),
    { role: 'assistant', meta: 'reel-claim', creator: 'Lindsay', links: [L('Dgzf5s3ocJA')], at: at(122) }];
  assert.deepEqual(missedLinks(msgs, 'Lindsay', NOW), [L('DgLfPczI6B6')]);
  assert.deepEqual(missedLinks(msgs, 'Chris', NOW), []);
});

test('the chat is told where each link really went, also after a move', () => {
  const msgs = [{ role: 'user', content: 'Now lindsay', at: at(17) }, { role: 'user', content: L('A1'), at: at(60) }, { role: 'user', content: L('A2'), at: at(70) },
    { role: 'assistant', meta: 'reel-done', creator: 'Chris', links: [L('A1')], at: at(80) }];
  const c = reelContext(msgs, NOW);
  assert.match(c, /17:17 said "Now lindsay"/);
  assert.match(c, /A1\/ -> handled for Chris\n/);
  assert.match(c, /A2\/ -> NOT added anywhere/);
  assert.match(reelContext([...msgs, { role: 'assistant', meta: 'reel-done', creator: 'Lindsay', moved_from: 'Chris', links: [L('A1')], at: at(90) }], NOW), /A1\/ -> handled for Lindsay/);
  assert.equal(reelContext([{ role: 'user', content: 'lindsay', at: at(1) }], NOW), '');
});

test('the three made-up answers of Jan 2 are caught, honest ones pass', () => {
  for (const t of [
    "Got it—my mistake. Let me move those to Lindsay's board instead. Which post date should they go on?",
    "Got it. Those 5 posts are already on Lindsay's carousel board in her calendar—no need to add them again.",
    'The system shows nothing was added today through WhatsApp because I added them through this chat interface, not by sharing the links.',
  ]) assert.equal(claimsFiled(t), true, t);
  for (const t of ["I haven't added those links yet. Which creator are they for?", '12 carousels were added for Chris today.', "Those links are not on Lindsay's board yet.", "I've added the ad code to the draft."]) assert.equal(claimsFiled(t), false, t);
});

test('file_reels only takes links that were sent, and reports each one', async () => {
  const sent = [L('A1'), L('A2')];
  assert.ok((await fileReels({ creator: 'Lindsay', links: [L('FAKE')] }, { sent })).error);
  assert.ok((await fileReels({ creator: 'Lindsay', links: sent, move_from: 'Lindsay' }, { sent })).error);
  const calls = [];
  const r = await fileReels({ creator: 'lindsay', links: [...sent, L('FAKE')], move_from: 'chris' }, { by: 'Pratham', sent, move: async (x) => { calls.push(x); return x.link === L('A1') ? { ok: true, title: 'T', slot: '2027-01-05' } : { ok: false, error: "it isn't on Chris's board" }; } });
  assert.deepEqual(calls.map((c) => [c.from, c.to, c.link]), [['Chris', 'Lindsay', L('A1')], ['Chris', 'Lindsay', L('A2')]]);
  assert.deepEqual([r.filed, r.links, r.result[0]], [true, [L('A1')], '✅ Moved "T" to Lindsay\'s board for Tue 5 Jan, taken off Chris\'s']);
  assert.match(r.result[1], /^❌/);
});

test('caption and transcript come back out of a card', () => {
  const b = (type, t) => ({ type, [type]: { rich_text: [{ plain_text: t }] } });
  assert.deepEqual(readCardBlocks([b('paragraph', 'Reference reel: x'), b('paragraph', 'Caption: hi'), b('heading_2', 'TRANSCRIPT'), b('paragraph', 'one '), b('paragraph', 'two')]), { caption: 'hi', transcript: 'one two' });
  assert.deepEqual(readCardBlocks([b('paragraph', 'Reference carousel: x'), b('paragraph', 'Caption: hi')]), { caption: 'hi', transcript: null });
});

test('moving: right board first, then a filled slot goes back to NA and a new card is archived', async () => {
  const code = 'MOVEme1';
  for (const slot of [true, false]) {
    const ops = [];
    const T = (s) => ({ type: 'title', title: [{ plain_text: s }] });
    const schema = { properties: { 'Video Title': { type: 'title', title: {} }, Ref: { type: 'url', url: {} }, Status: { type: 'status', status: { options: [{ name: '1- Idea Assigned' }, { name: 'Archived' }] } }, TYPE: { type: 'select', select: { options: [{ name: 'CAROUSEL' }, { name: 'PERSONAL' }] } }, 'POST DATE': { type: 'date', date: {} } } };
    const card = { id: 'card1', url: 'u', last_edited_time: at(0), properties: { 'Video Title': T('X'), Ref: { type: 'url', url: L(code) }, Status: { type: 'status', status: { name: '1- Idea Assigned' } }, TYPE: { type: 'select', select: { name: 'CAROUSEL' } } } };
    const real = globalThis.fetch; process.env.NOTION_TOKEN ||= 'x';
    globalThis.fetch = async (url, o = {}) => {
      const u = String(url), body = o.body ? JSON.parse(o.body) : null, J = (x) => new Response(JSON.stringify(x), { status: 200, headers: { 'content-type': 'application/json' } });
      if (!u.includes('api.notion.com')) return J({ content: [{ type: 'text', text: 'X' }], usage: {} });
      const path = u.split('/v1')[1]; if (o.method !== 'GET' && !path.endsWith('/query')) ops.push([o.method, path, body]);
      if (path.includes('/query')) {
        if (path.includes('4215bfda')) return J({ results: [{ id: 'log1', properties: { Details: { rich_text: [{ plain_text: `creator=Chris|title=X|kind=carousel|link=${L(code)}|card=https://app.notion.com/p/${slot ? 'NA' : 'X'}-449508e99dda81b5ad8df84e0bd16b48|from=P` }] } } }] });
        return J({ results: path.includes('2a1508e9') ? [card] : [] });
      }
      if (path.startsWith('/data_sources/')) return J(schema);
      if (path.includes('/children')) return J({ results: [{ id: 'b1', type: 'paragraph', paragraph: { rich_text: [{ plain_text: 'Caption: hi' }] } }] });
      return J({ id: 'new', url: 'https://n/new', properties: {} });
    };
    try {
      const { moveReel, _setClaimWait } = await import('../lib/reelintake.js'); _setClaimWait(0);
      const r = await moveReel({ from: 'Chris', to: 'Lindsay', link: L(code), by: 'Pratham' });
      assert.equal(r.cleared, slot ? 'slot' : 'archived');
      const made = ops.findIndex((o) => o[1] === '/pages'), off = ops.findIndex((o) => o[1] === '/pages/card1');
      assert.ok(made >= 0 && off > made);
      const p = ops[off][2].properties;
      if (slot) { assert.equal(p['Video Title'].title[0].text.content, 'NA'); assert.equal(p.Ref.url, null); assert.ok(!p['POST DATE']); } else { assert.equal(p['POST DATE'].date, null); assert.equal(p.Status.status.name, 'Archived'); }
      assert.ok(!ops.some((o) => o[0] === 'DELETE' && o[1].includes('/pages/')));
    } finally { globalThis.fetch = real; }
  }
});
