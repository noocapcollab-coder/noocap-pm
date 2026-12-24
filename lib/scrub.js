// Name scrub (Harsh, Dec 24: the script writer no longer works with NOOCAP, "remove [his] name from everywhere").
// Every heartbeat, until nothing is left, the PM rewrites text fields in its own tables that still carry the old
// name to "the script writer", keeping each piece's formatting and links, and clears any select set to him.
// The name is stored encoded so the code itself carries it nowhere readable.
import { notion } from './notion.js';

const OLD = Buffer.from('UnVkcmFrc2g=', 'base64').toString();
const RE = new RegExp(`${OLD}(?:'s)?`, 'gi');
export const swapName = (s) => String(s).replace(RE, (m, i, all) => {
  const start = i === 0 || /[.!?:\n]\s*$|^[\s"'(\[]*$/.test(all.slice(Math.max(0, i - 3), i));
  const out = /'s$/i.test(m) ? "script writer's" : 'script writer';
  return (start ? 'The ' : 'the ') + out;
});

export const TABLES = {
  deals: '70d26268-6d57-4d45-abf7-a599c6f8e0f4', outbox: '12116e41-602e-431f-9907-3154545889ab',
  agentLog: '4215bfda-0191-4e77-a40b-4c2d8b6e0d70', lessons: '1e7ad6d4-df5d-4c01-84aa-59cb1d2e86d8',
  memory: '9e77872b-4b7d-4524-926d-e684a6e797fe', brandWiki: '3eddcd77-b77d-43fd-aca2-9cd19f35b7b7',
  testBank: 'f525b932-565c-40b3-83bd-5bea95a9e16f', statusHistory: '713e41de-cf62-45b1-8652-bc2f2ad6ea7f',
  revenue: '9f799a64-92cb-4d7b-83b7-100f5bc77464', runs: 'caf1a59e-ec98-4af1-b522-b4a23aa5d1e3',
};

// Pure: the property patch for one page, or null when nothing in it carries the name
export function scrubPatch(page) {
  const set = {};
  for (const [k, p] of Object.entries(page.properties || {})) {
    if (p.type === 'title' || p.type === 'rich_text') {
      const parts = p[p.type] || [];
      if (!parts.some((t) => RE.test(t.plain_text || ''))) continue;
      RE.lastIndex = 0;
      set[k] = { [p.type]: parts.map((t) => (t.type === 'text'
        ? { type: 'text', text: { content: swapName(t.text.content), link: t.text.link || null }, annotations: t.annotations }
        : { type: 'text', text: { content: swapName(t.plain_text || '') }, annotations: t.annotations })) };
    } else if (p.type === 'select' && p.select && RE.test(p.select.name)) set[k] = { select: null };
    else if (p.type === 'multi_select' && (p.multi_select || []).some((o) => RE.test(o.name))) set[k] = { multi_select: p.multi_select.filter((o) => !RE.test(o.name)).map((o) => ({ name: o.name })) };
    RE.lastIndex = 0;
  }
  return Object.keys(set).length ? set : null;
}

export async function runScrub({ budget = 40 } = {}) {
  let fixed = 0; const left = [];
  for (const [name, ds] of Object.entries(TABLES)) {
    if (fixed >= budget) { left.push(name); continue; }
    let schema;
    try { schema = await notion('GET', `/data_sources/${ds}`); } catch { continue; }
    const filters = Object.entries(schema.properties || {}).flatMap(([k, p]) => (
      p.type === 'title' ? [{ property: k, title: { contains: OLD } }]
        : p.type === 'rich_text' ? [{ property: k, rich_text: { contains: OLD } }]
          : p.type === 'select' && (p.select?.options || []).some((o) => RE.test(o.name)) ? [{ property: k, select: { equals: (p.select.options.find((o) => RE.test(o.name)) || {}).name } }]
            : []));
    RE.lastIndex = 0;
    if (!filters.length) continue;
    for (let i = 0; i < filters.length && fixed < budget; i += 90) {
      const res = await notion('POST', `/data_sources/${ds}/query`, { page_size: Math.min(100, budget - fixed), filter: { or: filters.slice(i, i + 90) } }).catch(() => ({ results: [] }));
      for (const page of res.results || []) {
        const patch = scrubPatch(page);
        if (!patch) continue;
        await notion('PATCH', `/pages/${page.id}`, { properties: patch }).then(() => { fixed++; }).catch(() => {});
      }
      if (res.has_more) left.push(name);
    }
  }
  return { fixed, left: [...new Set(left)] };
}
