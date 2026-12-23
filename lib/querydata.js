// query_data: the chat brain reads any NOOCAP table with any filter, so a question no special tool was built for
// still gets a real answer (Harsh, Dec 23: "I want it to work as an AI, answer every single thing about my agency").
// Read-only. Field names are matched loosely ("paid date" = "Paid Date"), values by the field's own type.
import { notion, flatten } from './notion.js';
import { DS, BOARDS } from './tools.js';

const TABLES = {
  deals: DS.deals, revenue: DS.revenue, cuts: DS.cuts, agent_log: DS.agentLog, memory: DS.memory,
  intake: DS.intake, tracker: DS.tracker, leads: DS.leads,
  outbox: '12116e41-602e-431f-9907-3154545889ab',
  lessons: '1e7ad6d4-df5d-4c01-84aa-59cb1d2e86d8',
};
const norm = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');

// Pure. A table name or a creator name to its data source id.
export function tableId(name) {
  const k = norm(name).replace(/s$/, '');
  for (const [t, id] of Object.entries(TABLES)) if (norm(t).replace(/s$/, '') === k) return id;
  const alias = { branddeal: DS.deals, deal: DS.deals, pipeline: DS.deals, agentlog: DS.agentLog, log: DS.agentLog, edittracker: DS.tracker, email: TABLES.outbox, approval: TABLES.outbox, pmlesson: TABLES.lessons, lesson: TABLES.lessons, videointake: DS.intake, sponsorrevenue: DS.revenue };
  if (alias[k]) return alias[k];
  const b = BOARDS.find((x) => norm(x.creator).startsWith(k.slice(0, 4)) && k.length >= 3);
  return b ? b.ds : null;
}

// Pure. One Notion filter from a loose {field, equals|contains|on_or_after|on_or_before|is_empty} and the schema.
export function toFilter(f, schema) {
  const name = Object.keys(schema).find((n) => norm(n) === norm(f.field)) || Object.keys(schema).find((n) => norm(n).includes(norm(f.field)));
  if (!name) return null;
  const type = schema[name].type;
  const out = [];
  const val = f.equals ?? f.contains;
  if (f.is_empty != null) out.push({ property: name, [type]: f.is_empty ? { is_empty: true } : { is_not_empty: true } });
  if (['date', 'created_time', 'last_edited_time'].includes(type)) {
    const key = type === 'date' ? 'date' : type;
    const base = type === 'date' ? { property: name } : { timestamp: type };
    if (f.on_or_after) out.push({ ...base, [key]: { on_or_after: f.on_or_after } });
    if (f.on_or_before) out.push({ ...base, [key]: { on_or_before: f.on_or_before } });
    if (f.equals) out.push({ ...base, [key]: { equals: f.equals } });
  } else if (val != null && val !== '') {
    if (type === 'checkbox') out.push({ property: name, checkbox: { equals: /^(true|yes|1|checked)$/i.test(String(val)) } });
    else if (type === 'number') out.push({ property: name, number: { equals: Number(val) } });
    else if (type === 'select' || type === 'status') out.push({ property: name, [type]: { equals: String(val) } });
    else if (type === 'multi_select') out.push({ property: name, multi_select: { contains: String(val) } });
    else if (['title', 'rich_text', 'email', 'url', 'phone_number'].includes(type)) out.push({ property: name, [type]: f.equals != null ? { equals: String(val) } : { contains: String(val) } });
  }
  return out;
}

export async function queryData({ table, filters = [], sort_field, newest_first = true, limit = 50, schema_only = false } = {}) {
  const ds = tableId(table);
  if (!ds) return { error: `No table called "${table}". Tables: ${Object.keys(TABLES).join(', ')}, or a creator name for their board (${BOARDS.map((b) => b.creator).join(', ')}).` };
  const meta = await notion('GET', `/data_sources/${ds}`);
  const schema = meta.properties || {};
  if (schema_only) return { table, fields: Object.fromEntries(Object.entries(schema).map(([n, v]) => [n, v.type === 'select' || v.type === 'status' ? `${v.type}: ${(v[v.type]?.options || []).map((o) => o.name).slice(0, 30).join(', ')}` : v.type])) };
  const parts = [];
  const unknown = [];
  for (const f of filters || []) { const x = toFilter(f, schema); if (x === null) unknown.push(f.field); else parts.push(...x); }
  const sortName = sort_field && (Object.keys(schema).find((n) => norm(n) === norm(sort_field)));
  const body = { page_size: Math.min(Math.max(Number(limit) || 50, 1), 100) };
  if (parts.length) body.filter = parts.length === 1 ? parts[0] : { and: parts };
  body.sorts = [sortName ? { property: sortName, direction: newest_first ? 'descending' : 'ascending' } : { timestamp: 'last_edited_time', direction: 'descending' }];
  const r = await notion('POST', `/data_sources/${ds}/query`, body);
  const rows = (r.results || []).map((p) => {
    const f = flatten(p);
    for (const k of Object.keys(f)) if (typeof f[k] === 'string' && f[k].length > 600) f[k] = f[k].slice(0, 600) + '…';
    return { url: p.url, ...f };
  });
  return { table, count: rows.length, more: !!r.has_more, ...(unknown.length ? { unknown_fields: unknown, hint: 'Call again with schema_only true to see the field names' } : {}), rows };
}
