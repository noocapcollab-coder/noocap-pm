import { test } from 'node:test';
import assert from 'node:assert/strict';
import { sendBrandNotesNow, brandNotesVerbatim, latestText } from '../lib/inbox.js';
import { scrubOurs } from '../lib/contacts.js';

// Harsh, Dec 15 ("make sure this shouldn't happen again"): a new round of brand changes reaches the editor from the PM
// itself, word for word, each screenshot where it sits in the email, no address of ours, and the row stamped so the
// n8n alert (cut at 1,300 characters, no screenshots) doesn't post a second copy.
const png = Buffer.alloc(20000, 1).toString('base64');
const email = {
  messageId: '<m1@mail>', date: '2026-12-14T17:40:33Z', subject: 'Re: Paid Collab',
  text: [
    'Hi! All the clips at the beginning of the video need to be replaced. Please',
    'check the attached file, where I\'ve edited a sample version for your',
    'reference.',
    'https://drive.google.com/file/d/AAA/view?usp=sharing',
    '[image: image.png]',
    'There\'s one more issue with the video: the AI avatar clip below currently',
    'has no motion graphics (MG) effects at all.',
    '[image: image.png]',
    'On Mon, Dec 14, 2026 at 11:17 AM noocap collab <noocapcollab@gmail.com>',
    'wrote:',
    '> our revised cut',
  ].join('\n'),
  attachments: [{ filename: 'a.png', mimeType: 'image/png', data: png }, { filename: 'b.png', mimeType: 'image/png', data: png }],
};

test('the PM posts the round itself: head and text, screenshot 1, text, screenshot 2, done line; then stamps the row', async () => {
  const sent = []; const patches = [];
  const real = globalThis.fetch;
  process.env.DISCORD_BOT_TOKEN = 'x'; process.env.NOTION_TOKEN = process.env.NOTION_TOKEN || 'x';
  globalThis.fetch = async (url, opt = {}) => {
    const u = String(url);
    const ok = (j) => ({ ok: true, status: 200, json: async () => j, text: async () => JSON.stringify(j), headers: new Map() });
    if (u.includes('api.notion.com') && /\/pages\//.test(u) && (opt.method || 'GET') === 'GET') return ok({ properties: { 'Editor Thread ID': { type: 'rich_text', rich_text: [{ plain_text: '157471306983198733' }] } } });
    if (u.includes('api.notion.com') && opt.method === 'PATCH') { patches.push(JSON.parse(opt.body)); return ok({}); }
    if (u.includes('api.notion.com')) return ok({ results: [] });
    if (u.includes('discord.com') && /\/messages$/.test(u) && opt.method === 'POST') {
      if (opt.body instanceof FormData) sent.push({ file: true, content: JSON.parse(opt.body.get('payload_json')).content });
      else sent.push({ content: JSON.parse(opt.body).content });
      return ok({ id: '1' });
    }
    return ok({});
  };
  try {
    const row = { id: 'row1', title: 'Fotor × Chris', editor: '', frame: 'https://f.io/x', source: 'tracker', revisions: 4 };
    const lines = brandNotesVerbatim(email);
    const r = await sendBrandNotesNow({ row, email, lines, round: 5 });
    assert.match(String(r), /posted/);
    const order = sent.map((m) => (m.file ? `FILE:${m.content}` : m.content));
    assert.equal(order.length, 5, JSON.stringify(order, null, 1));
    assert.match(order[0], /CHANGES REQUESTED.*round 5[\s\S]*Please check the attached file[\s\S]*drive\.google\.com\/file\/d\/AAA/);
    assert.equal(order[1], 'FILE:🖼️ Screenshot 1');
    assert.match(order[2], /AI avatar clip below currently has no motion graphics/);
    assert.equal(order[3], 'FILE:🖼️ Screenshot 2'); // the last thing in her email, so the done line comes after it
    assert.match(order[4], /type \*\*done\*\*/);
    assert.ok(!order.some((m) => /noocap|wrote:|revised cut|\[screenshot/.test(m)), JSON.stringify(order));
    assert.ok(patches.some((p) => p.properties?.['Feedback Posted']?.checkbox === true));
    assert.ok(patches.some((p) => p.properties?.['Changes Requested At']?.date?.start));
  } finally { globalThis.fetch = real; }
});

test('an AI reading is never posted as the brand\'s words: no text of their own, the n8n alert handles it', async () => {
  const r = await sendBrandNotesNow({ row: { id: 'r', title: 't' }, email: { text: '', attachments: [] }, lines: ['AI summary'], round: 2 });
  assert.equal(r, null);
});

test('our addresses are taken out, the brand\'s stay', () => {
  assert.equal(scrubOurs('reply to <noocapcollab@gmail.com> or marina@fotor.me').replace(/\s+/g, ' ').trim(), 'reply to or marina@fotor.me');
});

test('a reply header split over two lines ends the brand\'s latest text for every reader too', () => {
  assert.ok(!/revised cut|wrote/.test(latestText(email.text)));
});
