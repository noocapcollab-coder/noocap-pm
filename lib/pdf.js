// Turns the script on a video's Notion page into a clean PDF for the brand.
// The auto-added brief lives in a "📋" toggle and is left out, so only the script writer's script is exported.
import { PDFDocument, StandardFonts, rgb } from 'pdf-lib';
import { notion, titleOf } from './notion.js';

const BRIEF_TOGGLE = /^\s*📋|^\s*brief\b/i;
const LEGACY_BRIEF_HEADINGS = /^(brief|key points|must mention|deliverables|dates|brief links|full brief|source email|brief update.*)$/i;

async function children(id) {
  const out = [];
  let cursor;
  do {
    const res = await notion('GET', `/blocks/${id}/children?page_size=100${cursor ? '&start_cursor=' + cursor : ''}`);
    out.push(...(res.results || []));
    cursor = res.has_more ? res.next_cursor : undefined;
  } while (cursor && out.length < 1000);
  return out;
}

const runsOf = (b) => (b[b.type]?.rich_text || []).map((t) => ({ text: t.plain_text || '', bold: !!t.annotations?.bold, italic: !!t.annotations?.italic, code: !!t.annotations?.code }));
const textOf = (b) => runsOf(b).map((r) => r.text).join('');

// Where the script starts, given each top-level block's heading text (null for non-headings). A card revised after
// brand feedback keeps the old script and adds "UPDATED SCRIPT" below it; the brand gets only the newest version, never
// both (system check Nov 20, Manyfast x Duncan: "## Script" then "## UPDATED SCRIPT:" on one card). Pure, so it is tested.
export function scriptStart(headings) {
  const isScript = (t) => t != null && /script/i.test(t) && !BRIEF_TOGGLE.test(t);
  let newest = -1;
  (headings || []).forEach((t, i) => { if (isScript(t) && /\b(updated|revised|new|final)\b|\bv\s?\d+\b/i.test(t)) newest = i; });
  return newest >= 0 ? newest : (headings || []).findIndex(isScript);
}

// Collect the script blocks, skipping the brief
// A short line written fully in bold ("BRAD'S UPDATED SCRIPT:", "NOTES:") is a label like a heading (CapCut x Brad,
// Nov 25: the updated script and the team's notes sat under bold labels, not headings, so the brand would have got the
// old script, the new one and our internal notes in one PDF)
export function labelText(b) {
  if (/^heading_/.test(b.type)) return textOf(b);
  if (b.type !== 'paragraph') return null;
  const runs = runsOf(b).filter((r) => r.text.trim());
  const t = runs.map((r) => r.text).join('').trim();
  return runs.length && t.length <= 60 && runs.every((r) => r.bold) ? t : null;
}
export const NOTES_LABEL = /^\s*(?:our\s+|internal\s+|team\s+)?notes?\b[^a-z]*$|^\s*notes?\s+(?:for|to)\s+(?:the\s+)?brand\s*:?\s*$/i;
// Where the notes start (the first notes label after the script start), or -1. Pure, so it is tested.
export function notesStart(labels, from = 0) {
  return (labels || []).findIndex((t, i) => i > from && t != null && NOTES_LABEL.test(t));
}

// The team's notes written under a NOTES label on the card, for the email (verbatim, never in the PDF).
// "Please send them this:" in front is an instruction to us and is dropped.
export async function scriptNotes(pageId) {
  const top = await children(pageId);
  const labels = top.map(labelText);
  const at = notesStart(labels, Math.max(0, scriptStart(labels)));
  if (at < 0) return '';
  const lines = top.slice(at + 1).filter((b) => !['child_page', 'child_database', 'file', 'pdf', 'image', 'embed', 'bookmark'].includes(b.type)).map(textOf).map((t) => t.trim());
  return brandNotes(labels[at], lines.filter(Boolean).join('\n\n'));
}
// Only notes the writer marked for the brand go in the email: a "Notes for the brand" label, or notes that open with
// "Please send them this:". Anything else under NOTES is the team's production checklist and stays internal (CapCut x
// Brad, Dec 1 22:45 UTC: the revised script email carried the script writer's "Show the finished results within the first four
// seconds ... Never reference or display Codex" filming notes word for word; the second reader held it and the morning
// check of Dec 2 rejected it). Pure: the label and the notes text in, the text for the email (or '') out.
const SEND_THEM = /^\s*(please\s+)?(send|share|tell)\s+(them|the brand|the client)\s+(this|the following)\s*:?\s*\n?/i;
export function brandNotes(label, text) {
  const t = String(text || '').trim();
  if (!t) return '';
  const forBrand = /\b(for|to)\s+(the\s+)?brand\b/i.test(String(label || '')) || SEND_THEM.test(t);
  if (!forBrand) return '';
  return t.replace(SEND_THEM, '').replace(/\n{3,}/g, '\n\n').trim();
}

// "📌 Brand notes <day>" toggles the inbox adds to a card (lib/inbox.js) are notes for the team, not script: they stay
// out of the PDF and out of the script fingerprint, so a brand email that only adds notes never makes the card look
// like a new script version (CapCut x Chris (3), system check Nov 29: Mia's Nov 26 caption note added a toggle, the
// fingerprint changed, and the Nov 25 script was drafted again as "revised"). notesUpTo (a day) rebuilds the old
// fingerprint, which counted the toggles that existed then, for comparing with versions recorded before this fix.
export const BRAND_NOTES_TOGGLE = /^\s*📌/;
export function keepNotesToggle(text, notesUpTo) {
  if (!BRAND_NOTES_TOGGLE.test(text || '')) return true;
  if (!notesUpTo) return false;
  const day = (String(text).match(/\d{4}-\d{2}-\d{2}/) || [])[0];
  return !day || day <= String(notesUpTo).slice(0, 10);
}

export async function scriptBlocks(pageId, opts = {}) {
  const top = await children(pageId);
  const labels = top.map(labelText);
  const hasScriptHeading = scriptStart(labels);
  const notesAt = notesStart(labels, Math.max(0, hasScriptHeading));
  const upTo = notesAt >= 0 ? top.slice(0, notesAt) : top;
  // the label line itself ("BRAD'S UPDATED SCRIPT:") is not part of the script when it is a bold paragraph
  const list = hasScriptHeading >= 0 ? upTo.slice(hasScriptHeading + (top[hasScriptHeading]?.type === 'paragraph' ? 1 : 0)) : upTo;
  const out = [];
  let skipLevel = 0;
  for (const b of list) {
    const t = textOf(b);
    if ((b.type === 'toggle' || b[b.type]?.is_toggleable) && BRIEF_TOGGLE.test(t)) continue;
    if ((b.type === 'toggle' || b[b.type]?.is_toggleable) && !keepNotesToggle(t, opts.notesUpTo)) continue;
    const hl = /^heading_(\d)/.exec(b.type);
    if (hl) {
      const level = Number(hl[1]);
      if (LEGACY_BRIEF_HEADINGS.test(t.trim())) { skipLevel = level; continue; }
      if (skipLevel && level <= skipLevel) skipLevel = 0;
    }
    if (skipLevel) continue;
    // The script written inside a sub-page (e.g. a page called "Script" under the card): use that page's content
    if (b.type === 'child_page') {
      if (/script/i.test(b.child_page?.title || '') || list.length <= 3) {
        const sub = await scriptBlocks(b.id, opts);
        out.push(...sub);
      }
      continue;
    }
    if (b.type === 'child_database' || b.type === 'child_page' || b.type === 'file' || b.type === 'pdf' || b.type === 'image' || b.type === 'embed' || b.type === 'bookmark') continue;
    const item = { type: b.type, runs: runsOf(b), checked: b.to_do?.checked, kids: [] };
    if (b.has_children && ['bulleted_list_item', 'numbered_list_item', 'toggle', 'quote', 'callout', 'to_do', 'paragraph'].includes(b.type)) {
      for (const k of await children(b.id)) item.kids.push({ type: k.type, runs: runsOf(k), checked: k.to_do?.checked, kids: [] });
    }
    out.push(item);
  }
  return out;
}

// A short fingerprint of the script on a card (brief left out). A Script email records it for every card it carried, so
// a card back at 5 with a different fingerprint holds a new version of the script (Harsh, Nov 20: revised CapCut x
// Chris scripts 2 and 3 never went because the first versions already had). Card property edits don't change it.
export async function scriptFingerprint(pageId, opts = {}) {
  const flat = (items) => items.map((b) => [b.runs.map((r) => r.text).join(''), flat(b.kids || [])].join(' ')).join(' ');
  const text = flat(await scriptBlocks(pageId, opts)).replace(/\s+/g, ' ').trim().toLowerCase();
  if (text.length < 40) return null;
  const { createHash } = await import('node:crypto');
  return createHash('sha1').update(text).digest('hex').slice(0, 12);
}

// ---------- rendering ----------
const MAP = { '→': '->', '←': '<-', '✓': 'v', '✔': 'v', '✗': 'x', '❌': 'x', '✅': 'v', '⚠': '!', ' ': ' ', '​': '' };
function clean(font, s) {
  const set = new Set(font.getCharacterSet());
  let out = '';
  for (const ch of String(s)) {
    if (MAP[ch] !== undefined) { out += MAP[ch]; continue; }
    const cp = ch.codePointAt(0);
    if (ch === '\n' || set.has(cp)) out += ch;
  }
  return out;
}

// Width as drawn: pdf-lib measures with kerning but draws without it, so words measured as a whole
// came out wider than measured and ate the space after them ("YouTube.Same"). Sum the letters instead.
const wOf = (font, t, size) => { let w = 0; for (const ch of t) w += font.widthOfTextAtSize(ch, size); return w; };

export async function buildScriptPdf({ pageId, brand, creator, title }) {
  const page = await notion('GET', `/pages/${pageId}`);
  const videoTitle = title || titleOf(page);
  const blocks = await scriptBlocks(pageId);
  // A lone "Script" heading with nothing under it is not a script: never send an empty PDF
  const hasText = blocks.some((b) => !(/^heading_/.test(b.type) && /^\s*script\s*:?\s*$/i.test(b.runs.map((r) => r.text).join(''))) && (b.runs.some((r) => r.text.trim()) || b.kids.length));
  if (!hasText) throw new Error('The video page has no script text yet.');

  const doc = await PDFDocument.create();
  doc.setTitle(`${videoTitle} - Script`);
  doc.setAuthor('NOOCAP Media');
  const F = {
    reg: await doc.embedFont(StandardFonts.Helvetica),
    bold: await doc.embedFont(StandardFonts.HelveticaBold),
    ital: await doc.embedFont(StandardFonts.HelveticaOblique),
    boldital: await doc.embedFont(StandardFonts.HelveticaBoldOblique),
    mono: await doc.embedFont(StandardFonts.Courier),
  };
  const W = 595.28, H = 841.89, M = 56;
  const ink = rgb(0.1, 0.11, 0.13), muted = rgb(0.45, 0.48, 0.52), accent = rgb(0.05, 0.55, 0.5);
  let pg, y, pageNo = 0;

  const newPage = () => {
    pg = doc.addPage([W, H]);
    pageNo++;
    y = H - M;
    pg.drawText(clean(F.bold, 'NOOCAP MEDIA'), { x: M, y: H - 32, size: 8, font: F.bold, color: accent });
    pg.drawText(clean(F.reg, `${brand || ''}${brand && creator ? ' x ' : ''}${creator || ''}`), { x: W - M - F.reg.widthOfTextAtSize(clean(F.reg, `${brand || ''}${brand && creator ? ' x ' : ''}${creator || ''}`), 8), y: H - 32, size: 8, font: F.reg, color: muted });
    pg.drawText(`Page ${pageNo}`, { x: W / 2 - 12, y: 28, size: 8, font: F.reg, color: muted });
  };
  const ensure = (h) => { if (y - h < M) newPage(); };

  const fontFor = (r) => (r.code ? F.mono : r.bold && r.italic ? F.boldital : r.bold ? F.bold : r.italic ? F.ital : F.reg);

  // Lay out rich text runs with wrapping
  function paragraph(runs, { size = 11, x = M, width = W - 2 * M, lead = 1.45, color = ink, forceFont, prefix } = {}) {
    const words = [];
    for (const r of runs) {
      const font = forceFont || fontFor(r);
      const parts = clean(font, r.text).split(/(\s+)/);
      for (const p of parts) if (p) words.push({ t: p, font });
    }
    if (!words.length) { y -= size * 0.6; return; }
    const lineH = size * lead;
    let line = [];
    let lineW = 0;
    let first = true;
    const flush = () => {
      ensure(lineH);
      y -= lineH;
      if (first && prefix) pg.drawText(prefix.t, { x: x - prefix.w, y, size, font: prefix.font || F.reg, color });
      let cx = x;
      for (const w of line) {
        if (!(cx === x && /^\s+$/.test(w.t))) pg.drawText(w.t, { x: cx, y, size, font: w.font, color });
        cx += wOf(w.font, w.t, size);
      }
      line = []; lineW = 0; first = false;
    };
    for (const w of words) {
      if (w.t.includes('\n')) { flush(); continue; }
      const ww = wOf(w.font, w.t, size);
      if (lineW + ww > width && line.length && !/^\s+$/.test(w.t)) {
        flush();
        if (/^\s+$/.test(w.t)) continue;
      }
      line.push(w); lineW += ww;
    }
    if (line.length) flush();
  }

  newPage();
  // Title block
  paragraph([{ text: videoTitle, bold: true }], { size: 20, lead: 1.25 });
  y -= 4;
  const dateStr = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
  paragraph([{ text: `Script${brand ? ' for ' + brand : ''}${creator ? ' · ' + creator : ''} · ${dateStr}` }], { size: 10, color: muted });
  y -= 8;
  pg.drawLine({ start: { x: M, y }, end: { x: W - M, y }, thickness: 0.8, color: accent });
  y -= 14;

  let num = 0;
  const render = (b, depth = 0) => {
    const x = M + depth * 18;
    const width = W - M - x;
    if (b.type !== 'numbered_list_item') num = 0;
    switch (b.type) {
      case 'heading_1': y -= 8; paragraph(b.runs, { size: 17, x, width, forceFont: F.bold, lead: 1.3 }); y -= 2; break;
      case 'heading_2': y -= 6; paragraph(b.runs, { size: 14.5, x, width, forceFont: F.bold, lead: 1.3 }); y -= 2; break;
      case 'heading_3': y -= 4; paragraph(b.runs, { size: 12.5, x, width, forceFont: F.bold, lead: 1.3 }); break;
      case 'bulleted_list_item': paragraph(b.runs, { x: x + 14, width: width - 14, prefix: { t: '•', w: 11 } }); break;
      case 'numbered_list_item': num++; paragraph(b.runs, { x: x + 16, width: width - 16, prefix: { t: `${num}.`, w: 15 } }); break;
      case 'to_do': paragraph(b.runs, { x: x + 16, width: width - 16, prefix: { t: b.checked ? '[x]' : '[ ]', w: 16 } }); break;
      case 'quote': case 'callout': {
        const top = y;
        paragraph(b.runs, { x: x + 12, width: width - 12, forceFont: F.ital, color: rgb(0.25, 0.27, 0.3) });
        if (top > y) pg.drawLine({ start: { x: x + 3, y: Math.min(top - 3, H - M) }, end: { x: x + 3, y: y - 2 }, thickness: 2, color: accent });
        break;
      }
      case 'code': paragraph(b.runs, { x: x + 8, width: width - 8, forceFont: F.mono, size: 9.5 }); break;
      case 'divider': ensure(14); y -= 8; pg.drawLine({ start: { x, y }, end: { x: W - M, y }, thickness: 0.5, color: muted }); y -= 6; break;
      case 'toggle': paragraph(b.runs, { x, width, forceFont: F.bold }); break;
      default: paragraph(b.runs, { x, width }); y -= 3;
    }
    for (const k of b.kids || []) render(k, depth + 1);
  };
  for (const b of blocks) render(b);

  const bytes = await doc.save();
  const safe = String(videoTitle).replace(/[^\w\- ]+/g, '').trim().replace(/\s+/g, '_').slice(0, 60) || 'Script';
  return { filename: `${safe}_Script.pdf`, mimeType: 'application/pdf', data: Buffer.from(bytes).toString('base64'), pages: pageNo };
}
