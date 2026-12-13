// Search the second brain (brain/sources markdown + brain/graphify-out/graph.json), bundled with the app.
// Used by the Ask PM tool search_brain, on WhatsApp and in the HQ chat. No AI: keyword scoring over sections,
// plus the graph's neighbours of the matching concepts, so the answer can follow links between brands, creators,
// rules and SOPs. Nothing in the brain carries money (lib/brain.js strips it).
import fs from 'node:fs';
import path from 'node:path';

const ROOT = path.join(process.cwd(), 'brain');
let cache = null;
const STOP = new Set('the a an and or of to in on for with is are was were be what who how why when which do does did we our us you about this that it any there have has from at by as can should'.split(' '));
export const terms = (q) => [...new Set(String(q || '').toLowerCase().replace(/[^a-z0-9@.\s-]/g, ' ').split(/\s+/).filter((w) => w.length > 1 && !STOP.has(w)))];

function walk(dir, out = []) {
  for (const e of fs.existsSync(dir) ? fs.readdirSync(dir, { withFileTypes: true }) : []) {
    const p = path.join(dir, e.name);
    if (e.isDirectory()) walk(p, out); else if (e.name.endsWith('.md')) out.push(p);
  }
  return out;
}

export function loadBrain(root = ROOT) {
  if (cache && cache.root === root) return cache;
  const sections = [];
  for (const file of walk(path.join(root, 'sources'))) {
    const rel = path.relative(path.join(root, 'sources'), file);
    const text = fs.readFileSync(file, 'utf8');
    const title = (text.match(/^# (.+)$/m) || [])[1] || rel;
    const parts = text.split(/\n(?=## )/);
    for (const part of parts) sections.push({ file: rel, title, heading: (part.match(/^## (.+)$/m) || [])[1] || title, text: part.trim(), lc: part.toLowerCase(), titleLc: `${title} ${rel}`.toLowerCase() });
  }
  let graph = { nodes: [], links: [] };
  try { graph = JSON.parse(fs.readFileSync(path.join(root, 'graphify-out', 'graph.json'), 'utf8')); } catch { /* no graph yet */ }
  const nodes = new Map((graph.nodes || []).map((n) => [n.id, n]));
  const adj = new Map();
  for (const e of graph.links || graph.edges || []) {
    for (const [a, b] of [[e.source, e.target], [e.target, e.source]]) { if (!adj.has(a)) adj.set(a, []); adj.get(a).push({ to: b, rel: e.relation || e.label || 'related to' }); }
  }
  // Names that point at one brand or one creator: a brand's file name ("elevenlabs") or its page title squashed, and
  // a creator's first name ("david" for david-iya.md)
  const brandKeys = new Set();
  const creatorKeys = new Set();
  for (const s of sections) {
    const [cat, base = ''] = s.file.split(/[\\/]/);
    const slug = base.replace(/\.md$/, '');
    if (cat === 'brands') { brandKeys.add(slug); const k = squash(s.title); if (k.length >= 3) brandKeys.add(k); }
    if (cat === 'creators') creatorKeys.add(slug.split('-')[0]);
  }
  cache = { root, sections, nodes, adj, brandKeys, creatorKeys };
  return cache;
}

const squash = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
// "replying" finds "reply", "hooks" finds "hook", "performed" finds "performs" (sections are matched by substring)
export const stem = (w) => (w.length > 6 && /ing$/.test(w) ? w.slice(0, -3) : w.length > 5 && /ed$/.test(w) ? w.slice(0, -2) : w.length > 4 && /s$/.test(w) && !/ss$/.test(w) ? w.slice(0, -1) : w);

// Which brand and creator a question names. A brand can be one word or two run together ("eleven labs").
export function named(t, b) {
  const brand = t.some((w, i) => (w.length >= 3 && (b.brandKeys.has(w) || b.brandKeys.has(`${w}ai`))) || (t[i + 1] && b.brandKeys.has(w + t[i + 1])));
  const creators = t.map((w) => w.replace(/'s$/, '')).filter((w) => b.creatorKeys.has(w));
  return { brand, creators };
}

// Harsh, Dec 13: the PM should use everything in the second brain. With 667 brand pages, a general question ("how
// do we handle a contract") used to come back as random brand pages, so when no brand is named, brand pages count for
// much less and the SOPs, lessons, style, scripts and performance count for more; a creator's name lifts that
// creator's own pages (style, scripts, feedback, performance).
const CAT_WEIGHT = { lessons: 1.6, pages: 1.6, rules: 1.6, systems: 1.4, editing: 1.4, scripts: 1.4, performance: 1.4, feedback: 1.4, creators: 1.2 };
const PER_FILE = 3;

export function searchBrain(query, { max = 8, root } = {}) {
  const b = loadBrain(root);
  const raw = terms(query);
  if (!raw.length) return { results: [], links: [] };
  const t = [...new Set(raw.map(stem))];
  const who = named(raw, b);
  // rare words count more (IDF), and a word in the page title (a brand or creator name) counts most
  const N = b.sections.length || 1;
  const idf = Object.fromEntries(t.map((w) => [w, Math.log(1 + N / (1 + b.sections.filter((s) => s.lc.includes(w) || s.titleLc.includes(w)).length))]));
  const scored = b.sections.map((s) => {
    let score = 0;
    for (const w of t) {
      const n = s.lc.split(w).length - 1;
      if (n) score += idf[w] * (1 + Math.min(n, 4) * 0.25);
      if (s.titleLc.includes(w)) score += idf[w] * 6;
    }
    const all = t.every((w) => s.lc.includes(w) || s.titleLc.includes(w));
    const [cat, base = ''] = s.file.split(/[\\/]/);
    let weight = cat === 'brands' ? (who.brand ? 1 : 0.2) : (CAT_WEIGHT[cat] || 1);
    if (who.creators.length && cat !== 'brands' && who.creators.some((c) => base.startsWith(c))) weight *= 2;
    return { s, score: score * (all ? 1.2 : 1) * weight };
  }).filter((x) => x.score > 0).sort((a, b2) => b2.score - a.score);
  // At most three sections from one file, so one long page can't fill the whole answer
  const perFile = new Map();
  const picked = [];
  for (const x of scored) {
    const n = perFile.get(x.s.file) || 0;
    if (n >= PER_FILE) continue;
    perFile.set(x.s.file, n + 1);
    picked.push(x);
    if (picked.length >= max) break;
  }
  const results = picked.map(({ s }) => ({ source: s.file, title: s.title, section: s.heading, text: s.text.slice(0, 1500) }));
  // Graph: concepts whose label matches, and what they connect to
  const links = [];
  for (const [id, n] of b.nodes) {
    const label = String(n.label || id).toLowerCase();
    if (!t.some((w) => w.length > 3 && (N < 50 || idf[w] > 2) && new RegExp(`\\b${w.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`).test(label))) continue;
    const near = (b.adj.get(id) || []).slice(0, 8).map((x) => `${x.rel} ${b.nodes.get(x.to)?.label || x.to}`);
    if (near.length) links.push(`${n.label || id}: ${near.join('; ')}`);
    if (links.length >= 8) break;
  }
  return { results, links };
}

// The creator pages, always in the PM's context (cached), so it knows each creator and the brands they worked with
// without having to search first. Small (about 13 KB); everything else stays behind search_brain.
let basicsCache = null;
export function brainBasics(root = ROOT) {
  if (basicsCache && basicsCache.root === root) return basicsCache.text;
  const dir = path.join(root, 'sources', 'creators');
  const files = fs.existsSync(dir) ? fs.readdirSync(dir).filter((f) => f.endsWith('.md')).sort() : [];
  const body = files.map((f) => fs.readFileSync(path.join(dir, f), 'utf8').replace(/\[\[([^\]|]+)(\|[^\]]+)?\]\]/g, '$1').trim()).join('\n\n');
  const text = body ? `SECOND BRAIN, CREATORS (always loaded; search_brain has the rest):\n${body.slice(0, 20000)}` : '';
  basicsCache = { root, text };
  return text;
}
