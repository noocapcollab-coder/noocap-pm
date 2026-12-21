// A brand asking for the title, thumbnail / cover, caption or description gets them straight from the video card, in
// its thread, with the cover image attached (Harsh, Dec 14: "whenever such email comes the PM knows what to do").
// SpeakOn AI x Chris (2): Cassie asked for the cover title on Dec 8 and "the thumbnail and title" on Dec 9; the PM sent
// a wrong "revised cut in 1 to 2 days" reply and then nothing, though the card had COVER.jpg, Cover Title and YT Title.
// Nothing is sent when the card is missing what was asked or the deal has more than one video it could be: then the
// brand email takes the normal path. The wording is the saved reply "assets_share" (Reply Templates).
import { notion, plain, queryAll } from './notion.js';
import { BOARDS } from './tools.js';
import { CREATOR_KEY } from './actions.js';

const ASK = /\b(?:share|send|provide|forward|give|need|have|get|attach|confirm|let (?:us|me) know|what(?:'s| is| are| will be)|could you|can you|would you|please|kindly)\b[^.?!\n]{0,80}?\b(thumbnails?|cover(?: images?| photos?| titles?| art)?|titles?|captions?|descriptions?|copy for the post)\b/gi;
const CHANGE = /\b(?:change|update|revise|fix|edit|replace|remove|tweak|adjust|shorten|make|swap|rewrite)\b[^.?!\n]{0,30}$/i;

// Which of the four the brand asks us for (pure): ['title', 'thumbnail', 'caption', 'description']
export function assetAsk(text) {
  const t = String(text || '').replace(/[’]/g, "'");
  const want = new Set();
  for (const m of t.matchAll(ASK)) {
    const before = t.slice(Math.max(0, m.index - 40), m.index + m[0].length - m[1].length);
    if (CHANGE.test(before)) continue; // "please change the title" is a change note for the team
    const all = m[0].toLowerCase();
    // "the thumbnail and title", "caption and description": every word in the asked phrase counts
    if (/thumbnail|cover(?! title)/.test(all) || /cover (?:image|photo|art)/.test(all)) want.add('thumbnail');
    if (/cover titles?/.test(all)) { want.add('thumbnail'); want.add('title'); }
    const tail = t.slice(m.index + m[0].length, m.index + m[0].length + 40).toLowerCase();
    const words = all + ' ' + (tail.match(/^\s*(?:,|and|&|\+|as well as)\s*(?:the\s+)?(?:\w+\s+)?(thumbnails?|cover|titles?|captions?|descriptions?)/)?.[0] || '');
    if (/\btitles?\b/.test(words)) want.add('title');
    if (/thumbnail|\bcover\b/.test(words)) want.add('thumbnail');
    if (/captions?|copy for the post/.test(words)) want.add('caption');
    if (/descriptions?/.test(words)) want.add('description');
  }
  return ['title', 'thumbnail', 'caption', 'description'].filter((x) => want.has(x));
}

// "Turn every call into [notion] notes" → "Turn every call into Notion notes" (the brackets mark a logo on the cover)
export const coverText = (s) => String(s || '').replace(/\\?\[\s*([^\]\\]+?)\s*\\?\]/g, (_, w) => w.charAt(0).toUpperCase() + w.slice(1)).replace(/\s+/g, ' ').trim();

const prop = (p, ...names) => { for (const n of names) { const v = plain(p?.properties?.[n]); if (v && String(v).trim()) return String(v).trim(); } return ''; };
const status = (p) => parseInt(plain(Object.entries(p?.properties || {}).find(([n]) => n.toLowerCase() === 'status')?.[1]) || '', 10);
const coverFile = (p) => (p?.properties?.Cover?.files || [])[0] || null;

// The lines of the email for what was asked, from the card (pure). missing = asked but not on the card.
export function assetLines(card, want) {
  const lines = [], missing = [];
  const title = prop(card, 'YT Title', 'Title', 'Post Title');
  const cover = coverText(prop(card, 'Cover Title'));
  if (want.includes('title')) { if (title) lines.push(`Title: ${title}`); else if (cover && !want.includes('thumbnail')) lines.push(`Title: ${cover}`); else missing.push('title'); }
  if (want.includes('thumbnail')) {
    if (coverFile(card)) lines.push(`Thumbnail: attached${cover ? ` (the text on it reads "${cover}")` : ''}`);
    else missing.push('thumbnail');
  }
  if (want.includes('caption')) { const c = prop(card, 'Caption', 'Instagram Caption'); if (c) lines.push(`Caption:\n${c}`); else missing.push('caption'); const tk = prop(card, 'TikTok Caption'); if (c && tk && tk !== c) lines.push(`TikTok caption:\n${tk}`); }
  if (want.includes('description')) { const d = prop(card, 'YT Description', 'Description'); if (d) lines.push(`YouTube description:\n${d}`); else missing.push('description'); }
  return { lines, missing };
}

// "the title and thumbnail", "the caption" (pure)
export function whatList(want) {
  const names = { title: 'title', thumbnail: 'thumbnail', caption: 'caption', description: 'description' };
  const w = want.map((x) => names[x]);
  return w.length > 1 ? `the ${w.slice(0, -1).join(', ')} and ${w[w.length - 1]}` : `the ${w[0]}`;
}

// The video card the brand means: the linked card while it is still in progress, else the deal's one card not yet
// posted. Two possible cards and no video number in the email: null (Harsh's).
export async function assetCard(deal, text = '') {
  const id = (String(deal?.linkedVideo || '').match(/([0-9a-f]{32})(?:\?|$)/i) || [])[1];
  let linked = null;
  if (id) linked = await notion('GET', `/pages/${id}`).catch(() => null);
  const board = BOARDS.find((b) => CREATOR_KEY(b.creator) === CREATOR_KEY(deal?.creator || ''));
  const key = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  let open = [];
  if (board && deal?.brand) {
    const pages = await queryAll(board.ds, undefined, { useCache: false }).catch(() => []);
    open = pages.filter((p) => !p.in_trash && key(plain(Object.values(p.properties || {}).find((v) => v.type === 'title'))).includes(key(deal.brand)) && !(status(p) >= 12));
  }
  if (linked && !(status(linked) >= 12) && (!open.length || open.some((p) => p.id === linked.id)) && open.length <= 1) return linked;
  if (open.length === 1) return open[0];
  const n = (String(text).match(/\bvideo\s*#?\s*(\d)\b|\b(second|third|first)\s+video\b/i) || []);
  const num = n[1] ? Number(n[1]) : { first: 1, second: 2, third: 3 }[String(n[2] || '').toLowerCase()];
  if (num && open.length > 1) {
    const hit = open.filter((p) => { const t = plain(Object.values(p.properties || {}).find((v) => v.type === 'title')); const m = t.match(/\((\d)\)\s*$|\s(\d)\s*$/); return (m ? Number(m[1] || m[2]) : 1) === num; });
    if (hit.length === 1) return hit[0];
  }
  return null;
}

// Send it. email = { from, text, threadId, messageId, subject, date }. Returns { sent, text }.
export async function assetsReply(email, deal, latest) {
  const want = assetAsk(latest);
  if (!want.length) return { sent: false, text: 'not an ask for the title, thumbnail, caption or description' };
  const card = await assetCard(deal, latest);
  if (!card) return { sent: false, text: `asked for ${whatList(want)}, but the deal has no single video card in progress to take them from` };
  const { lines, missing } = assetLines(card, want);
  if (missing.length) return { sent: false, text: `asked for ${whatList(want)}, but the video card has no ${missing.join(' or ')}` };
  const { loadTemplates, fillTemplate, ASSETS_FALLBACK } = await import('./replytemplates.js');
  const t = (await loadTemplates()).find((x) => x.key === 'assets_share');
  if (t && !t.active) return { sent: false, text: 'the saved reply assets_share is switched off' };
  const isAre = want.length > 1 || want.includes('thumbnail') && want.includes('title') ? 'are' : 'is';
  // The weekly wording update may drop the placeholders: then the original wording is used
  const body = fillTemplate((t?.body && t.body.includes('{assets}') && t.body.includes('{what}') ? t.body : ASSETS_FALLBACK), { from: email.from, deal, text: latest })
    .replace(/\{what\}/g, `${isAre} ${whatList(want)}`).replace(/\{assets\}/g, lines.join('\n\n'));
  let sendFile;
  if (want.includes('thumbnail')) {
    const f = coverFile(card);
    const res = await fetch(f.file?.url || f.external?.url);
    if (!res.ok) return { sent: false, text: 'could not download the cover from the card' };
    const { uploadToNotion } = await import('./briefs.js');
    const mimeType = res.headers.get('content-type') || 'image/jpeg';
    const up = await uploadToNotion({ filename: f.name || 'cover.jpg', mimeType, data: Buffer.from(await res.arrayBuffer()).toString('base64') });
    if (!up) return { sent: false, text: 'could not attach the cover' };
    sendFile = [{ type: 'file_upload', file_upload: { id: up }, name: String(f.name || 'cover.jpg').slice(0, 100) }];
  }
  const sender = (String(email.from || '').match(/[\w.+-]+@[\w.-]+\.\w+/) || [])[0];
  const here = { ...deal, ...(email.threadId ? { threadId: email.threadId, messageRfc: email.messageId || deal.messageRfc } : {}), ...(sender ? { brandEmail: sender } : {}) };
  const cardTitle = plain(Object.values(card.properties || {}).find((v) => v.type === 'title'));
  const { createDraft, autoSend } = await import('./outbox.js');
  const r = await createDraft({ kind: 'Reply', deal: here, subject: `Re: ${here.threadSubject || deal.brand}`, body, attach: sendFile ? 'File' : 'None', sendFile, video: card.url || deal.linkedVideo, notify: false,
    why: `Fixed reply (sends on its own) [template:assets_share] ${whatList(want)} from the card "${cardTitle}"` });
  if (!r?.created || !r.id) return { sent: false, text: `reply not made: ${r?.reason || 'unknown'}` };
  const sent = await autoSend(r.id);
  if (sent?.held) return { sent: true, text: `${whatList(want)} reply held in Approvals: ${sent.why}` };
  return { sent: true, text: `Sent ${whatList(want)} from "${cardTitle}" to ${here.brandEmail}` };
}

// Catch-up for asks the PM missed (heartbeat): the brand's latest email in a deal's thread asks for these, it is under
// 10 days old, and nothing we sent since gave them (no "Title:" / "Thumbnail:" line). Pure check on the deal transcript.
export function missedAssetAsk(transcript, now = Date.now()) {
  const blocks = String(transcript || '').split(/\n(?=📨 )/);
  // The newest brand email that ASKED, not just the newest brand email: Cassie asked on Dec 9, then wrote "Looking
  // forward about it!" on Dec 11, and the catch-up looked only at that and skipped her (SpeakOn AI x Chris, Dec 14)
  let ask = null;
  for (const b of blocks) {
    const m = b.match(/^📨\s*(\d{4}-\d{2}-\d{2})\s*·\s*(us|brand)\b[^\n]*?(?:<br\s*\/?>|\n)([\s\S]*)$/i);
    if (!m) continue;
    const body = m[3].replace(/<br\s*\/?>/gi, '\n').replace(/\\([[\]_*<>])/g, '$1');
    if (m[2].toLowerCase() === 'brand') {
      // the brand's own words only: our quoted email under "On ... wrote:" is not theirs
      const own = body.split(/\n(?:On .{5,120}wrote:|发件人|From: )/)[0];
      const want = assetAsk(own);
      if (want.length) ask = { date: m[1], text: own, want };
    } else if (ask && /^(?:Title|Thumbnail|Caption):/m.test(body)) ask = null; // answered
  }
  if (!ask || now - Date.parse(ask.date) > 10 * 864e5) return null;
  return ask;
}

// Once an hour: deals at Submitted or later whose latest brand email asked for these and got no answer
export async function catchUpAssetAsks() {
  const { openDeals, claimOnce } = await import('./briefs.js');
  const { readTranscript } = await import('./memory.js');
  const deals = (await openDeals()).filter((d) => d.channel !== 'WhatsApp' && d.threadId && ['Submitted', 'Approved', 'Posted'].includes(d.stage));
  const out = [];
  for (const deal of deals) {
    const miss = missedAssetAsk(await readTranscript(deal.id, 60000).catch(() => ''));
    if (!miss) continue;
    if (!(await claimOnce(`Assets reply · ${deal.id} · ${miss.date}`, 24 * 30).catch(() => false))) continue;
    const r = await assetsReply({ from: deal.brandEmail, text: miss.text, threadId: deal.threadId, messageId: deal.messageRfc }, deal, miss.text).catch((e) => ({ sent: false, text: String(e.message).slice(0, 100) }));
    out.push(`${deal.brand} × ${deal.creator}: ${r.text}`);
  }
  return out;
}

// System check Dec 14 (Fotor x Duncan): Zoey wrote "Thanks for sharing the updated cut! We'll review it. In the meantime,
// could you also prepare and share the cover image and final posting caption ..." about round 4. The reader called it
// video_feedback, so the row went back to Changes and the "passed your notes to our editor, revised cut in 1 to 2 working
// days" ack was drafted, though nothing in it asks to change the cut (rule 95). An email whose every sentence is either an
// ask for the cover / thumbnail / caption / title / hashtags or carries no edit instruction is an assets ask (pure).
const ASSET_WORD = /\b(?:thumbnails?|cover(?:\s+(?:images?|photos?|titles?|art))?|captions?|hashtags?|titles?|descriptions?)\b|#[A-Za-z]\w+/i;
const EDIT_SIGNAL = /\b(?:change|changes|fix|fixes|remove|replace|adjust|trim|shorten|swap|re-?record|redo|re-?edit|music|audio|voice-?over|subtitles?|scene|seconds?|watermark|b-?roll|footage|intro|outro|hook|frame|reshoot|speed\s+up|slow\s+down|\d{1,2}:\d{2})\b/i;
// Which way a video_feedback email goes when it only asks about the post's assets: 'reply' (send them from the card),
// 'hold' (the brand approved the video and set notes for the cover / caption, so nothing old is sent; KooKo AI x Valeri,
// Dec 21) or null (real change notes for the editor). Pure.
export function assetsRoute(x, text) {
  if (!x?.feedback || !assetOnlyAsk(text)) return null;
  return x.approved_after_changes ? 'hold' : 'reply';
}
export function assetOnlyAsk(text) {
  const t = String(text || '');
  if (!assetAsk(t).length) return false;
  return t.split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean).every((x) => ASSET_WORD.test(x) || !EDIT_SIGNAL.test(x));
}

// ── Caption wording the brand hands us (Harsh, Dec 21: KooKo AI x Valeri, "Please include the following promotion in
// your caption (feel free to rephrase): KOOKO is having their biggest New Year deal ..."). The line goes into the card's
// Caption, TikTok Caption and YT Description at once, and when the brand asked to review the caption, a fixed reply with
// the updated caption is drafted in their thread, so nobody has to copy it by hand.

// The wording the brand wants in the caption, or null. Pure.
export function captionAddition(text) {
  const t = String(text || '').replace(/\r/g, '');
  const m = t.match(/\b(?:include|add|mention|use|put|insert)\b[^.\n]{0,140}?\b(?:in|to|into|on)\s+(?:your|the)\s+(?:post\s+|ig\s+|instagram\s+)?caption\b[^:\n]*:[ \t]*\n*[ \t]*([^\n]+(?:\n(?![ \t]*\n)[^\n]+)*)/i);
  if (!m) return null;
  const line = m[1].replace(/^["“'»\s]+|["”'«\s]+$/g, '').replace(/\s+/g, ' ').trim();
  if (line.length < 12 || /^(?:best|thanks|regards|cheers)\b/i.test(line)) return null;
  return line.slice(0, 600);
}

// The caption with the brand's line added above the sponsor line / hashtags, or null when it is already there. Pure.
export function withCaptionLine(caption, line) {
  const c = String(caption || '').trim();
  const key = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9%]/g, '');
  if (!line || key(c).includes(key(line).slice(0, 40))) return null;
  const add = String(line).replace(/\s+[—–]\s+/g, ', ');
  if (!c) return add;
  const parts = c.split(/\n\s*\n/);
  const at = parts.findIndex((p) => /^\s*(?:this video is sponsored|#ad\b|#)/i.test(p));
  if (at === -1) return `${c}\n\n${add}`;
  parts.splice(at, 0, add);
  return parts.join('\n\n');
}

// Put the line into every caption field the card has. Returns the new Caption (or the old one when nothing changed).
export async function applyCaptionLine(card, line) {
  const set = {};
  let caption = prop(card, 'Caption', 'Post Caption');
  for (const name of ['Caption', 'TikTok Caption', 'YT Description']) {
    const p = card?.properties?.[name];
    if (!p || p.type !== 'rich_text') continue;
    const next = withCaptionLine(plain(p), line);
    if (!next) continue;
    set[name] = { rich_text: [{ type: 'text', text: { content: next.slice(0, 1990) } }] };
    if (name === 'Caption') caption = next;
  }
  if (Object.keys(set).length) await notion('PATCH', `/pages/${card.id}`, { properties: set });
  return { caption, changed: Object.keys(set) };
}

// The fixed reply carrying the updated caption. Pure.
export function captionReplyBody(caption, { coverToFollow = false } = {}) {
  return ['Hi {name},', '', 'Thanks, glad you like the video! Here is the caption for your review, with your promotion included:', '', caption, '',
    ...(coverToFollow ? ['We\'re making the new cover with your notes and will share it here in this thread for your review.', ''] : []),
    'Best,', '{creator}\'s Team'].join('\n');
}

// Brand approved the video and gave caption wording: apply it to the card and draft the reply. Returns { done, text }.
export async function captionLineReply(email, deal, latest) {
  const line = captionAddition(latest);
  if (!line) return { done: false, text: 'no caption wording from the brand' };
  const card = await assetCard(deal, latest);
  if (!card) return { done: false, text: 'caption wording given, but no single video card to put it on' };
  const { caption, changed } = await applyCaptionLine(card, line);
  if (!assetAsk(latest).includes('caption') || !caption) return { done: true, text: `brand's caption line added to ${changed.join(', ') || 'the card (already there)'}` };
  const coverToFollow = assetAsk(latest).includes('thumbnail');
  const { fillTemplate } = await import('./replytemplates.js');
  const body = fillTemplate(captionReplyBody(caption, { coverToFollow }), { from: email.from, deal, text: latest });
  const sender = (String(email.from || '').match(/[\w.+-]+@[\w.-]+\.\w+/) || [])[0];
  const here = { ...deal, ...(email.threadId ? { threadId: email.threadId, messageRfc: email.messageId || deal.messageRfc } : {}), ...(sender ? { brandEmail: sender } : {}) };
  const { createDraft } = await import('./outbox.js');
  const r = await createDraft({ kind: 'Reply', deal: here, subject: `Re: ${here.threadSubject || deal.brand}`, body, video: card.url || deal.linkedVideo, context: latest,
    why: `Needs you: caption with the brand's wording for review${coverToFollow ? ', new cover to follow' : ''} [template:caption_line] (caption fields updated: ${changed.join(', ') || 'already had it'})` });
  return { done: true, text: r?.created ? `caption with the brand's line drafted for you to send (${changed.join(', ') || 'card already had it'})` : `caption updated on the card, reply not made: ${r?.reason || 'unknown'}` };
}
