// Brand Email on the video cards (Harsh, Nov 9): every sponsor card shows who at the brand gets our scripts and cuts,
// copied from its deal: the brand contact we reply to plus anyone else from the brand's own company on the thread.
// The creator's team and our own inboxes are left out. WhatsApp deals say so instead. Runs hourly, writes only changes.
import { notion, plain, queryAll } from './notion.js';
import { DS } from './tools.js';
import { pickDealForRow } from './brandsend.js';

// Where the sponsor video gets posted (Harsh, Nov 30: "so that we know where the sponsor videos need to get posted").
// The deal's Platforms are copied to a "Post On" multi-select on the card and on its EDIT TRACKER row, hourly, with
// the Brand Email. A deal with no Platforms yet leaves the field alone.
export function postOn(deal) {
  return [...new Set((deal?.platforms || []).filter(Boolean))];
}
const sameSet = (a, b) => a.length === b.length && a.every((x) => b.includes(x));
const msNames = (prop) => (prop?.multi_select || []).map((o) => o.name);
async function syncPostOn(page, want, label, changed) {
  const prop = page.properties?.['Post On'];
  if (!want.length || !prop || prop.type !== 'multi_select' || sameSet(msNames(prop), want)) return;
  await notion('PATCH', `/pages/${page.id}`, { properties: { 'Post On': { multi_select: want.map((name) => ({ name })) } } });
  changed.push(`${label}: post on ${want.join(', ')}`);
}

const ADDR = /[\w.+'-]+@[\w-]+(?:\.[\w-]+)+/g;
const FREE = /^(gmail|googlemail|yahoo|outlook|hotmail|live|icloud|me|aol|proton|protonmail)\./i;
const company = (a) => { const d = (a.split('@')[1] || '').toLowerCase(); return FREE.test(d) ? a.toLowerCase() : d.split('.').slice(-2).join('.'); };

export function brandContacts(deal) {
  if (deal?.channel === 'WhatsApp') return 'Brand handled on WhatsApp (no email)';
  const main = ((String(deal?.brandEmail || '').match(ADDR) || [])[0] || '').toLowerCase();
  if (!main) return '';
  const home = company(main);
  const out = [main];
  for (const a of String(deal?.threadCc || '').match(ADDR) || []) {
    const k = a.toLowerCase();
    if (!out.includes(k) && !/noocap/i.test(k) && company(k) === home) out.push(k);
  }
  return out.slice(0, 5).join(', ');
}

const idOf = (u) => (String(u || '').match(/[0-9a-f]{32}/i) || [''])[0];

export async function syncBrandEmails(deals) {
  const changed = [];
  for (const d of deals) {
    const id = idOf(d.linkedVideo);
    const want = brandContacts(d);
    const where = postOn(d);
    if (!id || (!want && !where.length)) continue;
    try {
      const page = await notion('GET', `/pages/${id}`);
      await syncPostOn(page, where, `${d.brand} × ${d.creator}`, changed).catch(() => {});
      const prop = page.properties?.['Brand Email'];
      if (!want || !prop || prop.type !== 'rich_text') continue; // a board without the column
      if (String(plain(prop) || '').trim() === want) continue;
      await notion('PATCH', `/pages/${id}`, { properties: { 'Brand Email': { rich_text: [{ type: 'text', text: { content: want } }] } } });
      changed.push(`${d.brand} × ${d.creator}`);
    } catch { /* card gone or no access: next hour */ }
  }
  // The same contacts on each sponsor row in EDIT TRACKER (Harsh, Nov 13: "I want the mail ID of the brand the video is
  // going to"), so whoever sends or checks a cut sees where it goes. Rows not posted yet, matched by brand and creator.
  try {
    const rows = await queryAll(DS.tracker, { and: [{ property: 'TYPE', select: { equals: 'SPONSOR' } }, { property: 'Status', select: { does_not_equal: 'Posted' } }] }, { useCache: false });
    for (const r of rows) {
      const title = plain(r.properties?.['Video Title']);
      const creator = plain(r.properties?.Creator);
      const d = trackerDeal(deals, title, creator, String(plain(r.properties?.['Video ID']) || ''));
      const want = d ? brandContacts(d) : '';
      if (d) {
        await syncPostOn(r, postOn(d), `${title} (edit tracker)`, changed).catch(() => {});
        // The deal links one card; its other videos (Runway AI x Chris #2) get Post On on their own cards here
        const own = idOf(plain(r.properties?.['Video ID']));
        if (own && own !== idOf(d.linkedVideo) && postOn(d).length) {
          try { await syncPostOn(await notion('GET', `/pages/${own}`), postOn(d), title, changed); } catch { /* card gone: next hour */ }
        }
      }
      const prop = r.properties?.['Brand Email'];
      if (!want || !prop || String(plain(prop) || '').trim() === want) continue;
      try {
        await notion('PATCH', `/pages/${r.id}`, { properties: { 'Brand Email': { rich_text: [{ type: 'text', text: { content: want } }] } } });
        changed.push(`${title} (edit tracker)`);
      } catch { /* next hour */ }
    }
  } catch { /* EDIT TRACKER unreachable: next hour */ }
  return changed;
}

// The deal a sponsor row belongs to: the same pick the cut email uses (its own video card first, then open deals over
// finished ones), so the Brand Email shown is where the cut will actually go
export function trackerDeal(deals, title, creator, videoId) {
  return pickDealForRow({ title, creator, videoId }, deals);
}
