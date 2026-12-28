// Brief catcher: a brand emails a brief to noocapcollab -> the PM files it in Notion and pings the script writer.
// Called by n8n (Gmail trigger) through /api/brief-intake. Nothing here ever emails the brand.
import { notion, plain, titleOf, queryAll, clearCache } from './notion.js';
import { BOARDS, DS, todayIST, sponsorPostDate, istStamp } from './tools.js';
import { schemaOf, findProp, buildValue, briefBlocks, CREATOR_KEY } from './actions.js';
import { claude, HAIKU, costOf } from './claude.js';
import { threadSubject, isBounceSubject } from './mime.js';
import { CREATOR_DOMAINS as CREATOR_DOMAINS_ALL, isOurPerson } from './creatordomains.js';

const lc = (s) => String(s ?? '').toLowerCase().trim();
const CLOSED = ['Paid', 'Lost'];
const BEFORE_BRIEF = ['Inbound', 'Negotiating', 'Price Agreed', 'Signed'];
const ROSTER = BOARDS.map((b) => b.creator);
const SCRIPT_STATUS = 4; // "4- Script Draft"

// ---------- step 0: cheap filter, no AI ----------
const BRIEF_WORDS = /\b(brief|guideline|talking points?|key messag|creative direction|campaign|deliverable|script|requirements?|do'?s and don'?ts|dos and donts|mandator|messaging|go[- ]live|posting date|content plan)\b/i;
export const LINK_RE = /https?:\/\/[^\s<>"')\]]+/g;
export const DOC_LINK = /(feishu\.cn|feishu\.com|larksuite\.com|larkoffice\.com|docs\.google\.com|drive\.google\.com|notion\.so|notion\.site|dropbox\.com|frame\.io|box\.com|canva\.com|figma\.com|onedrive|sharepoint|dropbox)/i;

export function looksLikeBrief(email) {
  const from = lc(email.from);
  if (from.includes('noocapcollab')) return { ok: false, why: 'sent by us' };
  const text = `${email.subject || ''}\n${email.text || ''}`;
  const hasWords = BRIEF_WORDS.test(text);
  const hasDocLink = (text.match(LINK_RE) || []).some((u) => DOC_LINK.test(u));
  const hasFile = (email.attachments || []).some((a) => /pdf|word|document|presentation|slides|text/i.test(a.mimeType || '') || /\.(pdf|docx?|pptx?|key|txt)$/i.test(a.filename || ''));
  if (hasWords && (hasDocLink || hasFile || text.length > 400)) return { ok: true };
  if (/\bbrief\b/i.test(text) || /brief/i.test((email.attachments || []).map((a) => a.filename).join(' '))) return { ok: true };
  return { ok: false, why: 'no brief signals' };
}

// ---------- helpers ----------
// Everyone else on the brand's email (the creator, their manager, other brand people), so our replies keep them in the loop.
// Leaves out noocapcollab and the person we reply to. Merges with what the deal already has.
const ADDR_RE = /[\w.+'-]+@[\w-]+(?:\.[\w-]+)+/g;
// Same rules as the outbox's fixAddress (kept here so briefs.js doesn't import outbox.js at load time)
const OUR_FIX = { 'chriscordero.net': 'collab', 'buildroom.ai': 'collab', 'ninjaaitools.com': 'partnerships', 'automateaiconsulting.com': 'collab', 'valchy.ai': 'collab' };
function fixAddr(addr) {
  const [local, domain] = String(addr || '').toLowerCase().split('@');
  if (!local || !domain || domain === 'mail.gmail.com' || (local.length > 25 && /[+=]/.test(local))) return null;
  const want = OUR_FIX[domain];
  if (want && local !== want && Math.abs(local.length - want.length) <= 2 && (want.includes(local) || local.includes(want.slice(1)) || local.includes(want.slice(0, -1)))) return `${want}@${domain}`;
  return addr;
}
export function threadCcFrom(email, existing = '') {
  const sender = ((String(email.from || '').match(ADDR_RE) || [])[0] || '').toLowerCase();
  const seen = new Set();
  const out = [];
  for (const a of [...(String(existing || '').match(ADDR_RE) || []), ...(`${email.to || ''} ${email.cc || ''}`.match(ADDR_RE) || [])]) {
    const k = a.toLowerCase();
    if (seen.has(k) || k === sender || /noocapcollab@/i.test(k)) continue;
    seen.add(k); out.push(a);
  }
  return out.slice(0, 6).map((a) => fixAddr(a)).filter(Boolean).join(', ');
}

export async function alreadyHandled(messageId) {
  if (!messageId) return false;
  const res = await notion('POST', `/data_sources/${DS.agentLog}/query`, {
    page_size: 10,
    filter: { and: [{ property: 'Message ID', rich_text: { equals: String(messageId).slice(0, 1900) } }, { property: 'Area', select: { equals: 'Brand deals' } }] },
  });
  // Emails the PM couldn't place or skipped can be re-run (remove the PM-seen label in Gmail); real actions can't repeat
  // "Our email, still a lead" is a skip too (Outcome Skipped), so a missed loop-in can be re-run (Fotor x Chris, Nov 13)
  return (res.results || []).some((p) => !/^(Unmatched|Skipped|Our side|Our email, still a lead)/i.test(plain(p.properties?.Event) || '') && plain(p.properties?.Outcome) !== 'Skipped');
}

// The AI read this email and skipped it a few minutes ago (an AGENT LOG "Skipped: ..." row with a cost). Used to stop a
// second overlapping sweep paying for the same read again (token review, Nov 30). Pure part first, for the tests.
export const AI_SKIP_WINDOW_MIN = 10;
export function freshAiSkip(pages = [], now = Date.now(), mins = AI_SKIP_WINDOW_MIN) {
  return pages.some((p) => !p.in_trash && /^Skipped: /.test(plain(p.properties?.Event) || '') && Number(plain(p.properties?.['Cost USD']) || 0) > 0
    && now - Date.parse(p.created_time) < mins * 60e3);
}
export async function skippedByAiRecently(messageId) {
  if (!messageId) return false;
  const res = await notion('POST', `/data_sources/${DS.agentLog}/query`, {
    page_size: 5,
    filter: { and: [{ property: 'Message ID', rich_text: { equals: String(messageId).slice(0, 1900) } }, { property: 'Event', title: { starts_with: 'Skipped: ' } }, { timestamp: 'created_time', created_time: { after: new Date(Date.now() - AI_SKIP_WINDOW_MIN * 60e3).toISOString() } }] },
  }).catch(() => ({ results: [] }));
  return freshAiSkip(res.results || []);
}

// Reply times come back from Notion in UTC: turn them into India time, so the first 10 characters are the India date
// everywhere (a 4 AM IST reply must not read as the day before) and two times still compare within a day
// Follow-ups we sent by hand (or before the counter existed) live only in the Deal Memory history. The counter said 3
// for Joylo x Chris while the history showed 8 follow-ups since the Oct 1 script, so the PM drafted a 9th with
// "follow-up 4 of 5" (system check, Nov 7). Count history lines from our side that mention a follow-up, dated after the
// brand's last reply, and never chase on a lower number than that.
export function memoryFollowUps(memory, lastBrand) {
  const hist = String(memory || '').replace(/<br\s*\/?>/gi, '\n').split(/BILLING:|OPEN NOW:/i)[0];
  const since = lastBrand ? String(lastBrand).slice(0, 10) : '';
  const re = /(\d{4}-\d{2}-\d{2})\s*:?\s*(?:us|our side|we)\b[^\n.]*?\bfollow(?:ed)?[- ]?up/gi;
  let n = 0; let m;
  while ((m = re.exec(hist))) { if (!since || m[1] > since) n += 1; }
  return n;
}
const ist = (v) => (v && String(v).length > 10 && Number.isFinite(Date.parse(v)) ? istStamp(Date.parse(v)) : v);
// A brief that names the platforms fills an empty Platforms on the deal; one Harsh set is never overwritten (Nov 26)
async function platformsIfEmpty(deal, x) {
  if (!deal?.id || (deal.platforms || []).length || !(x?.platforms || []).length) return;
  await notion('PATCH', `/pages/${deal.id}`, { properties: { Platforms: { multi_select: [...new Set(x.platforms)].map((name) => ({ name })) } } }).catch(() => {});
}

// Pure. The live (not paused, not finished) deal of this creator whose Brand Email is one of the outside addresses on an
// email, or null. Used before a brief opens a new deal (ZeroPulp x Duncan, Dec 22 night check).
const FINISHED_STAGES = ['Posted', 'Invoiced', 'Paid', 'Lost', 'Closed', 'Declined', 'Cancelled'];
export function liveDealForContact(deals = [], fields = [], creator = '') {
  const addrs = fields.flatMap((v) => String(v || '').toLowerCase().match(/[\w.+-]+@[\w.-]+\.\w+/g) || [])
    .filter((a) => !/noocap|^(no-?reply|donotreply|notifications?|mailer-daemon)@/i.test(a));
  if (!addrs.length || !creator) return null;
  const hits = (deals || []).filter((d) => d && !d.paused && String(d.creator || '').toLowerCase() === String(creator).toLowerCase()
    && !FINISHED_STAGES.includes(String(d.stage || '')) && addrs.includes(String(d.brandEmail || '').trim().toLowerCase()));
  return hits.length === 1 ? hits[0] : null;
}

export async function openDeals({ withClosed = false } = {}) {
  const pages = await queryAll(DS.deals, undefined, { useCache: false });
  return pages.map((p) => {
    const get = (n) => plain(p.properties?.[n]);
    return {
      id: p.id, url: p.url, created: p.created_time,
      brand: get('Brand Name') || 'Untitled', creator: get('Creator'), stage: get('Deal Stage'),
      brandEmail: get('Brand Email'), deadline: get('Deadline'), deliverables: get('Deliverables'), platforms: (p.properties?.Platforms?.multi_select || []).map((o) => o.name), // A deal filed by hand with no email thread at all came from WhatsApp (Brad, Chris and Emtech forward their
      // deals): it's run on WhatsApp until an email thread shows up, so the PM never asks the brand for anything by email
      channel: get('Channel') || (!get('Thread ID') && !get('Message ID') && get('Deal Source') === 'Manually added' ? 'WhatsApp' : 'Email'), channelGuessed: !get('Channel'),
      paymentDetails: get('Payment Details') || '', linkedVideo: get('Linked Video'), threadId: get('Thread ID'), messageRfc: get('Message ID'), threadSubject: get('Thread Subject'), threadCc: get('Thread CC') || '', agentNotes: get('Agent Notes') || '',
      finalRate: get('Final Rate USD'), invoiceAmount: get('Invoice Amount'), paused: get('Paused') === true, needsCheck: get('Needs Check') === true,
      followUps: Math.max(Number(get('Follow-ups Sent') || 0), memoryFollowUps(get('Deal Memory'), get('Last Brand Reply'))), lastBrand: ist(get('Last Brand Reply')), lastOur: ist(get('Last Our Reply')),
      confirmed: get('Confirmed Date'), teamCc: get('Team CC Date'), scriptSent: get('Script Sent Date'), scriptApproved: get('Script Approved Date'),
      linksSent: get('Links Sent Date'), delivered: get('Delivered Date'), postedLinks: get('Posted Links'), invoiceSent: get('Invoice Sent Date'), invoiceDue: get('Invoice Due Date'), paidDate: get('Paid Date'),
      hasInvoiceFile: !!get('Invoice File'), invoiceNumber: get('Invoice Number') || '', notes: get('Notes') || '',
      nextAction: get('Next Action') || '', nextActionDate: get('Next Action Date'), lastReminder: get('Last Reminder Sent'),
      billing: get('Billing Details') || '', paymentTerms: get('Payment Terms') || '', stripeInvoices: get('Stripe Invoices') || '', billingRequested: get('Billing Request Sent'), billingReminders: Number(get('Billing Reminders Sent') || 0),
      memory: get('Deal Memory') || '', invoiceRequested: get('Invoice Requested') === true, sendWithInvoice: get('Send With Invoice') || '', adCodes: get('Ad Codes') || '', adCodesSent: get('Ad Codes Sent Date'), repostedDate: get('Reposted Date'),
      postingHold: get('Posting Hold') || '', postingHoldSince: get('Posting Hold Since'),
    };
  }).filter((d) => withClosed || !CLOSED.includes(d.stage));
}

// Public Google Docs can be read directly; anything private is just linked.
export async function readDocLink(url) {
  const m = String(url).match(/docs\.google\.com\/document\/d\/([\w-]+)/);
  if (!m) return null;
  try {
    const ctrl = new AbortController();
    const t = setTimeout(() => ctrl.abort(), 6000);
    const res = await fetch(`https://docs.google.com/document/d/${m[1]}/export?format=txt`, { signal: ctrl.signal, redirect: 'follow' });
    clearTimeout(t);
    if (!res.ok) return null;
    const type = res.headers.get('content-type') || '';
    if (!/text\/plain/.test(type)) return null; // a sign-in page means the doc is private
    const text = (await res.text()).trim();
    return text ? text.slice(0, 20000) : null;
  } catch {
    return null;
  }
}

// A brief belongs on a NEW card when the brand says it's another video, or the linked card is already past editing
// (approval, to post, ready, posted, archived) so it can't be the video this brief is about
const NUM_WORDS = { one: 1, two: 2, three: 3, four: 4, five: 5, six: 6, a: 1, an: 1, single: 1, double: 2, pair: 2 };
// How many separate reels a deal covers: the AI's count first, else "2 reels" / "two videos" / "3 UGC" in the deliverables
// "3 promotional videos for CapCut APP" counted as 1 because "promotional" wasn't an allowed word, so the $3,000
// three-video deal got one card (CapCut x Lindsay, Nov 12): any one word right before reels/videos is allowed now.
export function videoCount(x = {}, deal = {}) {
  const n = Number(x.video_count);
  if (Number.isInteger(n) && n > 0) return Math.min(n, 6);
  let text = `${x.deliverables || ''} ${deal.deliverables || ''}`.toLowerCase();
  // one video cross-posted as a Reel + TikTok + Short is still one video (KooKo AI x Valeri, Nov 26)
  { const cut = text.search(/\b(posted|published|shared|distributed|uploaded|repurposed)\s+(as|to|on|across)\b|\bcross[- ]?post|\bsyndicat|\bsame video\b/); if (cut > 0) text = text.slice(0, cut); }
  const m = text.match(/\b(\d+|one|two|three|four|five|six|a|an|single|double|pair)\s*(?:x\s*)?(?:of\s+)?(?:sponsored\s+|dedicated\s+|short[- ]form\s+|instagram\s+|ig\s+|tiktok\s+|ugc\s+|promotional\s+|promo\s+|branded\s+|vertical\s+|separate\s+|unique\s+|[a-z]+\s+(?=(?:reels?|videos?)\b))*(reels?|videos?|ugcs?|shorts|posts?|integrations?)\b/);
  if (!m) return 1;
  const v = /^\d+$/.test(m[1]) ? Number(m[1]) : NUM_WORDS[m[1]] || 1;
  return Math.max(1, Math.min(v, 6));
}

export function isNextVideo(x, linkedStatus) {
  if (!linkedStatus) return false;
  if (x?.new_video) return true;
  return linkedStatus >= 9 && !x?.is_update;
}

// ---------- step 1: AI reads the email ----------
const EXTRACT_TOOL = {
  name: 'record_brief',
  description: 'Record what this email is and the brief details.',
  input_schema: {
    type: 'object',
    properties: {
      is_brief: { type: 'boolean', description: 'True if this email delivers (or updates) a content brief / guidelines for a sponsored video. Creative direction counts even without a formal brief document: example or reference videos, inspiration links, angles or use cases to cover, or a request to send concepts / scripts before filming.' },
      is_update: { type: 'boolean', description: 'True if it revises a brief that was already sent' },
      new_video: { type: 'boolean', description: 'True if the brand is starting ANOTHER video or reel (a second reel, the next video of the package, a new collaboration) instead of changing the brief of the video already in progress' },
      confidence: { type: 'string', enum: ['high', 'medium', 'low'] },
      reason: { type: 'string', description: 'One short sentence' },
      brand: { type: 'string', description: 'Brand / company name as it would appear on the deal' },
      creator: { type: ['string', 'null'], enum: [...ROSTER, null], description: 'Which NOOCAP creator this is for' },
      deal_number: { type: ['integer', 'null'], description: 'Number of the matching open deal from the list, or null if none matches' },
      brief_links: { type: 'array', items: { type: 'string' }, description: 'Links to the brief or its assets, most important first' },
      brief_text: { type: 'string', description: 'The brief itself, cleaned up, if it is written in the email, the attachment or the readable doc. Keep all concrete requirements. Use short lines, "- " bullets and "## " headings. Leave out anything about the rate, budget, fee or payment. Empty if only a link was given.' },
      summary: { type: 'array', items: { type: 'string' }, description: 'The key points a scriptwriter must know for the content, max 6. Never mention the rate, price, budget, fee or payment: the scriptwriter must not see what the deal is worth.' },
      deliverables: { type: 'string' },
      platforms: { type: 'array', items: { type: 'string', enum: ['Instagram', 'TikTok', 'YouTube Shorts', 'YouTube', 'Facebook', 'LinkedIn', 'X', 'Newsletter', 'All platforms'] }, description: 'Where the brand wants the video posted, only as stated by the brand ("all platforms" or "everywhere" = All platforms). Empty if they do not say.' },
      video_count: { type: ['integer', 'null'], description: 'How many separate videos/reels this deal or brief covers ("2 reels" = 2, "3 UGC videos" = 3). Cross-posting the same video to other platforms does not add videos. Null if not stated.' },
      go_live_date: { type: ['string', 'null'], description: 'YYYY-MM-DD if a posting / go-live date is given' },
      draft_due_date: { type: ['string', 'null'], description: 'YYYY-MM-DD if a script or draft deadline is given' },
      must_mention: { type: 'array', items: { type: 'string' }, description: 'Links, codes, phrases or claims that must be said or shown' },
      script_provided: { type: 'boolean', description: 'True only if the email or the readable doc already contains the finished script to film, word for word (the spoken lines, often with HOOK / INTRO / CTA sections and VISUAL notes). False when it only gives talking points, angles or examples and the script still has to be written.' },
      script_text: { type: 'string', description: 'Only when script_provided: the script exactly as given, every spoken line and VISUAL / on-screen note in order, section labels kept. Do not reword, shorten or add anything. Leave out the rate, due dates and login details.' },
    },
    required: ['is_brief', 'confidence', 'reason', 'brand', 'creator', 'deal_number', 'brief_links', 'brief_text', 'summary'],
  },
};

async function extract(email, deals, docText) {
  const dealList = deals.map((d, i) => `${i + 1}. ${d.brand} | creator: ${d.creator || '?'} | stage: ${d.stage || '?'}${d.brandEmail ? ' | brand email: ' + d.brandEmail : ''}`).join('\n') || '(no open deals)';
  const content = [];
  // PDFs go in as their text only (see pdftext.js): far cheaper than sending the file itself
  const pdfs = await (await import('./pdftext.js')).attachmentText(email.attachments);
  content.push({
    type: 'text',
    text: `NOOCAP creators: ${ROSTER.join(', ')}. (Valeri may be spelled Valerie, David Iya may be just David.)

Open brand deals:
${dealList}

Email
From: ${email.from || ''}
To: ${email.to || ''}
Cc: ${email.cc || ''}
Date: ${email.date || ''}
Subject: ${email.subject || ''}
Attachments: ${(email.attachments || []).map((a) => a.filename).join(', ') || 'none'}

${String(email.text || '').slice(0, 9000)}
${docText ? `\n--- Text of the linked brief doc ---\n${docText.slice(0, 10000)}` : ''}${pdfs ? `\n\n${pdfs}` : ''}

Decide if this email delivers a sponsored-video brief, and record the details. Match the deal by brand name, sender domain and creator. If nothing matches clearly, deal_number is null.`,
  });
  const out = await claude({
    _job: 'briefs',
    model: HAIKU,
    max_tokens: 3000,
    system: 'You file incoming brand emails for NOOCAP Media, an agency that makes sponsored videos for creators. Be precise and never invent details that are not in the email or attachments.',
    tools: [EXTRACT_TOOL],
    tool_choice: { type: 'tool', name: 'record_brief' },
    messages: [{ role: 'user', content }],
  });
  const call = (out.content || []).find((c) => c.type === 'tool_use');
  const data = call?.input || { is_brief: false, confidence: 'low', reason: 'no answer' };
  if (data.summary && !Array.isArray(data.summary)) data.summary = String(data.summary).split(/\n|•|;\s/).map((t) => t.replace(/^[-*\s]+/, '').trim()).filter(Boolean);
  return { data, usage: out.usage };
}

// Video cards are seen by the script writer and editors: contracts, agreements, invoices and receipts never go on them,
// only brief files (Luma AI x Chris, Nov 6: the signed partnership agreement was attached to the card)
const PRIVATE_FILE = /contract|agreement|(?:^|[^a-z])inv[-_ ]?\d|\bnda\b|invoice|receipt|payment|w-?9|w-?8|tax|signed|docusign|sow\b|statement of work/i;
export const cardFiles = (atts) => (atts || []).filter((a) => !PRIVATE_FILE.test(a.filename || '')).slice(0, 2);

// ---------- Notion file upload for attachments ----------
export async function uploadToNotion(att) {
  if (!att?.data) return null;
  try {
    const created = await notion('POST', '/file_uploads', { mode: 'single_part', filename: att.filename || 'brief.pdf', content_type: att.mimeType || 'application/pdf' });
    const form = new FormData();
    form.append('file', new Blob([Buffer.from(att.data, 'base64')], { type: att.mimeType || 'application/pdf' }), att.filename || 'brief.pdf');
    const res = await fetch(created.upload_url || `https://api.notion.com/v1/file_uploads/${created.id}/send`, {
      method: 'POST',
      headers: { Authorization: 'Bearer ' + process.env.NOTION_TOKEN, 'Notion-Version': '2025-09-03' },
      body: form,
    });
    if (!res.ok) return null;
    return created.id;
  } catch {
    return null;
  }
}

// What the card's Brief field says once the brief is in: the brief link, else the file's name and where it sits. Pure.
export function briefFieldText(links = [], fileNames = []) {
  if (links.length) return links.join('\n');
  return fileNames.length ? `📎 ${fileNames.join(', ')} (open the card: the file is in the Brief section)` : '';
}
// A card at 1 or 2 (idea, waiting for brief) gets the brief: Status to Script Draft and the Brief field filled if empty.
// Returns true when it moved.
export async function startWaitingCard(pageId, { links = [], fileNames = [] } = {}) {
  const card = await notion('GET', `/pages/${pageId}`);
  const [sn, sv] = Object.entries(card.properties || {}).find(([n, v]) => /^status$/i.test(n) && ['status', 'select'].includes(v.type)) || [];
  const now = parseInt(plain(sv) || '0', 10) || 0;
  if (!sn || !(now >= 1 && now <= 2)) return false;
  const sch = await schemaOf(card.parent?.data_source_id);
  const opt = (sch?.[sn]?.status?.options || sch?.[sn]?.select?.options || []).find((o) => parseInt(o.name, 10) === SCRIPT_STATUS);
  if (!opt) return false;
  const props = { [sn]: sv.type === 'status' ? { status: { name: opt.name } } : { select: { name: opt.name } } };
  const [bn, bv] = Object.entries(card.properties || {}).find(([n]) => /^brief$/i.test(n)) || [];
  const text = briefFieldText(links, fileNames);
  if (bn && !plain(bv).trim() && text) {
    if (bv.type === 'url' && links[0]) props[bn] = { url: links[0] };
    else if (bv.type === 'rich_text') props[bn] = { rich_text: [{ type: 'text', text: { content: text.slice(0, 1900) } }] };
  }
  await notion('PATCH', `/pages/${pageId}`, { properties: props });
  return true;
}

// ---------- step 2: build the Notion page ----------
// Second brain on the card (Harsh, Nov 13: "maximize the second brain"): what we learned from past work with this brand,
// from its brand wiki (HOW THEY WORK, WATCH OUT), so the script avoids mistakes made before. Only lines that pass the
// script writer's strict money and contract filter, at most 8.
export async function brandNotesForTeam(brand) {
  try { const { wikiFor } = await import('./wiki.js'); return teamNotesFrom(await wikiFor(brand)); } catch { return []; }
}
// The creator's best hooks of the last 90 days (Content OS), so a sponsor script starts from what already works
export async function creatorWinners(creator) {
  try {
    const name = String(creator || '').replace(/^Valerie$/, 'Valeri');
    if (!name) return [];
    const since = new Date(Date.now() - 90 * 864e5).toISOString().slice(0, 10);
    const r = await notion('POST', '/data_sources/e8265c69-3e3e-451b-8fe0-9b4bfcbe8960/query', { page_size: 40, filter: { and: [{ property: 'Client', select: { equals: name } }, { property: 'Posted', date: { on_or_after: since } }] }, sorts: [{ property: 'Views', direction: 'descending' }] });
    const seen = new Set(); const out = [];
    for (const p of r.results || []) {
      const hook = String(plain(p.properties?.['Hook Line']) || plain(p.properties?.Video) || '').replace(/\s+/g, ' ').trim();
      const k = hook.toLowerCase().slice(0, 40);
      if (hook.length < 15 || seen.has(k)) continue;
      seen.add(k);
      out.push(`"${Array.from(hook).slice(0, 160).join('')}" (${Math.round(Number(p.properties?.Views?.number) || 0).toLocaleString('en-US')} views on ${p.properties?.Platform?.select?.name || 'social'})`);
      if (out.length >= 5) break;
    }
    return out;
  } catch { return []; }
}

export function teamNotesFrom(page) {
    if (!page) return [];
    const out = [];
    for (const sec of ['HOW THEY WORK', 'WATCH OUT']) {
      const m = page.match(new RegExp(`${sec}:\\s*([\\s\\S]*?)(?=\\n?(?:WHO|CONTACTS|DEALS|HOW THEY WORK|PAYMENT|WATCH OUT|OPEN NOW|DECISIONS FROM HARSH[^:]*):|$)`));
      if (!m) continue;
      for (const sent of m[1].replace(/\n+/g, ' ').split(/(?<=[.!?])\s+/)) {
        const t = sent.trim();
        if (t.length < 25 || /@|https?:/.test(t)) continue;
        if (forScriptWriter('x\n' + t).split('\n').length < 2) continue; // money, contract or payment: not for the team
        out.push(t.slice(0, 300));
      }
    }
    return [...new Set(out)].slice(0, 8);
}

export function pageBody({ x, email, links, uploads, docText, heading, brandNotes = [], winners = [] }) {
  const lines = [];
  // Key points are the reader's summary of the email, which also covers the contract and payment terms; none of that
  // belongs on a card the team sees (CapCut x Lindsay, Nov 12: "Collaboration agreement contract attached, needs
  // signature" and "Payment 100% within 7 days after ... invoice" reached the card). The full brief keeps its product
  // prices through noMoney below.
  const points = (x.summary || []).filter((s) => s && !CONTRACT_LINE.test(s) && !isDealMoney(s));
  if (points.length) {
    lines.push('## Key points');
    for (const s of points) lines.push('- ' + s);
  }
  if (x.must_mention?.length) {
    lines.push('## Must mention');
    for (const s of x.must_mention) lines.push('- ' + s);
  }
  if (x.deliverables) { lines.push('## Deliverables'); lines.push(x.deliverables); }
  const dates = [x.draft_due_date ? `Script / draft due: ${x.draft_due_date}` : '', x.go_live_date ? `Go live: ${x.go_live_date}` : ''].filter(Boolean);
  if (dates.length) { lines.push('## Dates'); for (const d of dates) lines.push('- ' + d); }
  if (links.length) { lines.push('## Brief links'); for (const l of links) lines.push('- ' + l); }
  if (brandNotes.length) { lines.push(`## From past work with ${x.brand || 'this brand'}`); for (const n of brandNotes) lines.push('- ' + n); }
  if (winners.length) { lines.push(`## This creator's best hooks lately`); for (const n of winners) lines.push('- ' + n); }
  const full = x.brief_text || docText || '';
  if (full) { lines.push('## Full brief'); lines.push(full); }
  // No "Source email" section on the card: who sent it and when is for the PM, not the script writer (Harsh, Nov 19)
  const inner = briefBlocks(noMoney(lines.join('\n'))).slice(1); // drop the default "Brief" heading
  for (const id of uploads) inner.push({ object: 'block', type: 'file', file: { type: 'file_upload', file_upload: { id } } });
  // Everything sits inside one collapsible "📋" block so the script (written below it) stays separate
  const label = heading || `📋 Brief from ${x.brand || 'the brand'} (auto-added, script goes below)`;
  // The brand (or creator) already wrote the script: it goes under "Script", ready to film, instead of being buried in the brief
  const given = !heading && x.script_provided && String(x.script_text || '').trim()
    ? [{ object: 'block', type: 'callout', callout: { icon: { type: 'emoji', emoji: '✅' }, rich_text: [{ type: 'text', text: { content: 'Script provided by the brand, as they wrote it. Film from this.' } }] } },
      ...String(x.script_text).split('\n').map((l) => l.trim()).filter(Boolean).slice(0, 90).map((l) => ({ object: 'block', type: 'paragraph', paragraph: { rich_text: [{ type: 'text', text: { content: l.slice(0, 1900) }, ...(/^[A-Z0-9 &:()\-–.]+$/.test(l) && l.length < 60 ? { annotations: { bold: true } } : {}) }] } }))]
    : [];
  return [
    { object: 'block', type: 'toggle', toggle: { rich_text: [{ type: 'text', text: { content: label } }], children: inner.slice(0, 98) } },
    ...(heading ? [] : [{ object: 'block', type: 'heading_2', heading_2: { rich_text: [{ type: 'text', text: { content: 'Script' } }] } }]),
    ...given,
  ];
}

export async function uniqueTitle(ds, base) {
  const schema = await schemaOf(ds);
  const titleName = Object.entries(schema).find(([, p]) => p.type === 'title')?.[0];
  const res = await notion('POST', `/data_sources/${ds}/query`, { page_size: 50, filter: { property: titleName, title: { starts_with: base } } });
  const n = (res.results || []).filter((p) => !p.in_trash).length;
  return { title: n ? `${base} #${n + 1}` : base, titleName, schema };
}

// Tag a sponsor video card as SPONSOR (Harsh, Dec 22: the editor auto-assign sends sponsor videos to Prateek by this tag).
// setIf(schema, props, 'type', 'SPONSOR') went through findProp, which only takes single-select columns, so the
// multi-select Type columns on Duncan's, Lindsay's and Valeri's boards were skipped and their sponsor cards had no Type
// (ZeroPulp x Duncan, AI Inspo x Duncan, Vmake AI x Lindsay). Some boards have two columns called Type (Chris: a files
// "Type" next to the "TYPE" select; Brad: a "Type" multi-select of Ad/Sponsored next to the "TYPE" select), so this takes
// the select or multi-select Type column that has a SPONSOR option, then one with "Sponsored", and keeps any tags a
// multi-select already has.
export function setSponsorType(schema, props, current = null) {
  const cols = Object.entries(schema || {}).filter(([n, p]) => lc(n).trim() === 'type' && (p.type === 'select' || p.type === 'multi_select'));
  const optsOf = (p) => (p.select?.options || p.multi_select?.options || []).map((o) => o.name);
  const pick = (re) => { for (const [n, p] of cols) { const o = optsOf(p).find((x) => re.test(x)); if (o) return [n, p, o]; } return null; };
  const hit = pick(/^sponsor$/i) || pick(/^sponsored$/i) || pick(/sponsor/i);
  if (!hit) return false;
  const [name, prop, opt] = hit;
  if (prop.type === 'select') { props[name] = { select: { name: opt } }; return true; }
  const keep = ((current && current[name]?.multi_select) || []).map((o) => o.name).filter((x) => x !== opt);
  props[name] = { multi_select: [...keep, opt].map((x) => ({ name: x })) };
  return true;
}

export function setIf(schema, props, field, value) {
  if (value === null || value === undefined || value === '') return;
  // Exact field names are allowed even for ID fields (the chat's safety block does not apply to the system itself)
  const found = schema[field] ? [field, schema[field]] : findProp(schema, field);
  if (!found) return;
  try { props[found[0]] = buildValue(found[1], value); } catch { /* option missing on this board: skip */ }
}

// The script writer never sees what the deal is worth: drop any line about the rate, budget, fee or payment
// Only lines about what the DEAL is worth go. Product prices in the brief ("$500 for 10 architect hours",
// "plans from $25 a month") stay, because the script has to say them.
const DEAL_WORDS = /\b(?:compensation|remuneration|payout|paypal|wire transfer|net ?(?:15|30|45|60))\b|\b(?:our|your|his|her|their|the|agreed|final|flat|creator|base|usual|collab|collaboration|sponsorship) (?:rates?|fees?)\b|\brate (?:card|works|of|is|stands|agreed)\b|\b(?:our|your|their|marketing|campaign) budget\b|\bbudget (?:is|of|for (?:this|the (?:collab|campaign|deal))|works|range)\b|\bpayment (?:terms|on|upon|within|details|method|schedule|after)\b|\b(?:send|sent|our|your) invoice\b|\binvoice (?:us|to|will|on|upon)\b/i;
const AMOUNT = /(?:[$€£₹]\s?\d|\b\d[\d,.]*\s?k?\s?(?:usd|dollars?|eur|euros?|gbp|inr|rupees?)\b)/i;
// fee / total / package / deliverables next to an amount is what the deal is worth ("Total fee: USD $1,300 for Instagram
// Reel and Story package" reached the script writer's channel, Luma AI x Chris, Nov 6)
const DEAL_CONTEXT = /\b(?:fees?|total|package|deliverables?|works for|within our|agreed|offer(?:ed|ing)?|deal|confirm(?:s|ed)?|collab(?:oration)?|sponsorship|we charge|charges?|quoted?|counter(?:ed)?|clos(?:e|ed|ing)|pay(?:ing)? (?:you|chris|us|him|her|the creator)|chris|creator|rate)\b/i;
function isDealMoney(line) {
  const l = String(line);
  return DEAL_WORDS.test(l) || (AMOUNT.test(l) && DEAL_CONTEXT.test(l));
}
export function noMoney(text) {
  return String(text || '').split('\n').filter((l) => !isDealMoney(l)).join('\n');
}
export const noMoneyList = (arr) => (arr || []).filter((l) => l && !isDealMoney(l));
// Contract business is for Harsh and Pratham only (it reaches them on WhatsApp): the script writer's channel drops any
// line about the contract, its clauses, signing, legal terms or payment, the same way it drops the rate.
const CONTRACT_LINE = /\b(?:contracts?|agreements?|clauses?|addendum|exclusivity|indemnif\w*|terminat\w*|liabilit\w*|docusign|e-?sign\w*|signed|signing|signature|legal|nda|invoices?|payments?|usage rights?|licens(?:e|ing)|whitelist\w*|net ?\d{2})\b/i;
// Hard stop for the script writer's channel (Harsh, Nov 7: "make sure this doesn't happen again"): no line with ANY
// amount or money word goes out, however it is phrased. Product prices live in the brief on the card, so the ping never
// needs them. The headline (first line) keeps its words but loses any amount too.
const ANY_AMOUNT = /(?:[$€£₹]\s?\d)|\b\d[\d,.]*\s?k?\s?(?:usd|dollars?|eur|euros?|gbp|inr|rupees?|bucks)\b|\b(?:usd|eur|gbp|inr)\s?\d/i;
// "Price", "pricing", "cost" and "budget" on their own are about the product in the video ("changing the price in
// Studio", Teamily AI x Brad, Nov 17: two of the brand's script notes were held back from the script writer). An amount, or a
// deal phrase ("our budget", "your rate"), still drops the line through ANY_AMOUNT and isDealMoney.
const MONEY_WORD = /\b(?:fees?|rates?|paid|payments?|pay(?:ing)?|invoices?|compensation|payout|deposit|upfront|50%|net ?\d{2})\b/i;
// Money words that are about the video's content, never the deal: "the hook should focus on budget pressure" (CapCut x
// Chris, Nov 17: Mia's hook note was dropped from the script writer's ping because of the word "budget"), "Black Friday price on
// the end card", "it cost me about a coffee", "paid partnership label". Amounts and deal phrases still drop the line.
const CONTENT_MONEY = /\b(?:budget[- ](?:pressure|friendly|conscious|constraints?|tools?|tips?|hacks?)|on a (?:tight )?budget|(?:tight|small|limited|marketing) budgets? (?:pressure|challenges?|constraints?)|(?:tight|small|limited) budgets?|(?:sale|black friday|cyber monday|discount(?:ed)?|holiday|end[- ]card|product|ticket|menu|listing|launch) prices?|pricing (?:page|plans?|tiers?|table)|costs? me|low[- ]cost|cost[- ](?:effective|saving)|paid (?:partnership|promotion)(?: (?:label|tag|disclosure))?)\b/gi;
export const moneyWordLine = (l) => MONEY_WORD.test(String(l || '').replace(CONTENT_MONEY, ' '));
// Brand Notes on video cards (rule 24, system check Nov 27): Dreamina x Chris's card got "Payment will be made within 7
// days after the video is delivered and published on Instagram" because isDealMoney only knows "payment within". Cards
// are seen by the writer, editors and creators, so payment, invoice and contract lines never go there in any phrasing.
export const cardNoteList = (arr) => (arr || []).filter((l) => l && !isDealMoney(l) && !moneyWordLine(l) && !CONTRACT_LINE.test(String(l)));
export function forScriptWriter(text) {
  const lines = String(text || '').split('\n');
  const head = String(lines[0] || '').replace(/[$€£₹]\s?\d[\d,.]*\s?k?|\b(?:usd|eur|gbp|inr)\s?\d[\d,.]*k?|\b\d[\d,.]*\s?k?\s?(?:usd|dollars?|eur|euros?|gbp|inr|rupees?|bucks)\b/gi, '').replace(/\s{2,}/g, ' ');
  return [head, ...lines.slice(1).filter((l) => !isDealMoney(l) && !CONTRACT_LINE.test(l) && !ANY_AMOUNT.test(l) && !moneyWordLine(l))].join('\n');
}

// ---------- step 3: tell the script writer ----------
// Channels: 'pm' = #pm-alerts, ONLY things a person has to act on. 'scripts' = the script writer's channel.
// 'log' = FYI updates: not posted anywhere (they're in the AGENT LOG and the HQ activity feed) unless
// DISCORD_LOG_WEBHOOK is set. Link previews are switched off (flags: 4) so messages stay compact.
// #pm-alerts keeps only what needs Harsh (Harsh, Nov 9: "it sends cluttered alerts"). Updates that need nothing from
// him (approved, cleared, sent, paid, a reply came in) are queued and posted once an hour as one short list, one line
// each. A needs-you alert already posted in the last 12 hours with the same headline is not posted again.
export const FYI_EMOJI = ['🎉', '✅', '📅', '▶️', '📝', '🤖', '🧾', '💸', '💰', '🆕', '🎬', '✏️', '⏸️', '📨', '📋', '⏳', '📎'];
const leadEmoji = (t) => (String(t).trim().match(/^(\p{Extended_Pictographic}\uFE0F?)/u) || [])[1] || '';
export const isFyi = (content) => { const e = leadEmoji(content).replace(/\uFE0F/g, ''); return !!e && FYI_EMOJI.some((f) => f.replace(/\uFE0F/g, '') === e) && !NEEDS_HARSH.test(String(content)); };
// Lines that ask Harsh to do something keep an alert in the channel whatever its emoji
const NEEDS_HARSH = /needs you|needs your|over to you|approval needed|still to send|no deal to send|couldn'?t|stopped chasing|please set|tell me|send it (?:to|from)|paste|ask \w+ to send|script ready|cut ready|chase (?:it|them|manually)|by hand|check with/i;
export const headlineOf = (content) => String(content).split('\n')[0].replace(/\*\*/g, '').replace(/<@\d+>/g, '').trim();
async function queueFyi(content) {
  await notion('POST', '/pages', { parent: { data_source_id: DS.agentLog }, properties: { Event: { title: [{ type: 'text', text: { content: ('Queued FYI · ' + headlineOf(content)).slice(0, 200) } }] }, Details: { rich_text: [{ type: 'text', text: { content: String(content).slice(0, 1900) } }] } } });
  return true;
}
// Only ONE copy of the PM may post an alert. Checking the log and then writing to it left a gap: several Vercel copies
// checked at the same moment, all saw nothing and all posted (5 Gemini notices at 10:12 UTC, Harsh, Nov 20). Now each
// copy writes its own claim row, waits a moment, re-reads every claim and posts only if its row is the first one.
// Notion's created_time is rounded to the minute, so ties go to the smallest page id: every copy picks the same winner.
export const winnerOf = (rows = []) => [...rows].filter((p) => !p.in_trash).sort((a, b) => String(a.created_time).localeCompare(String(b.created_time)) || String(a.id).localeCompare(String(b.id)))[0]?.id || null;
export async function claimOnce(key, hours = 12, details = '') {
  const since = new Date(Date.now() - hours * 36e5).toISOString();
  const q = (n) => notion('POST', `/data_sources/${DS.agentLog}/query`, { page_size: n, filter: { and: [{ property: 'Event', title: { equals: key } }, { timestamp: 'created_time', created_time: { after: since } }] } });
  if (((await q(1)).results || []).length) return false; // someone already has it, no row needed
  const props = { Event: { title: [{ type: 'text', text: { content: key.slice(0, 200) } }] }, Area: { select: { name: 'System' } }, Outcome: { select: { name: 'Alert' } } };
  if (details) props.Details = { rich_text: [{ type: 'text', text: { content: String(details).slice(0, 1900) } }] };
  const mine = await notion('POST', '/pages', { parent: { data_source_id: DS.agentLog }, properties: props });
  await new Promise((r) => setTimeout(r, 2500 + Math.floor(Math.random() * 2500)));
  const winner = winnerOf((await q(50)).results || []);
  return !winner || winner === mine.id;
}
async function postedRecently(content) {
  const key = ('Alert · ' + headlineOf(content)).slice(0, 200);
  return !(await claimOnce(key, 12).catch(() => true));
}
// Hourly: the queued updates as one message, grouped, one line each
export const FYI_MAX_AGE_MS = 24 * 3600 * 1000;
// Queued FYI rows split into the ones still worth posting and the ones too old to be news. Pure.
export function splitStaleFyi(rows = [], now = Date.now()) {
  const fresh = [], stale = [];
  for (const p of rows) (now - Date.parse(p.created_time || 0) > FYI_MAX_AGE_MS ? stale : fresh).push(p);
  return { fresh, stale };
}
export async function flushFyi() {
  const r = await notion('POST', `/data_sources/${DS.agentLog}/query`, { page_size: 60, filter: { property: 'Event', title: { starts_with: 'Queued FYI' } }, sorts: [{ timestamp: 'created_time', direction: 'ascending' }] }).catch(() => ({ results: [] }));
  const all = (r.results || []).filter((p) => !p.in_trash);
  // Updates older than a day are stale news: retire them quietly instead of posting a backlog (the digest never ran
  // from Nov 9 to Nov 21 because its hourly slot was always out of time, see hourlyTailTick in lib/heartbeat.js)
  const { fresh: rows, stale } = splitStaleFyi(all);
  for (const p of stale) await notion('PATCH', `/pages/${p.id}`, { properties: { Event: { title: [{ type: 'text', text: { content: plain(p.properties?.Event).replace(/^Queued FYI/, 'FYI expired').slice(0, 200) } }] } } }).catch(() => {});
  if (!rows.length) return 0;
  const lines = [...new Set(rows.map((p) => plain(p.properties?.Event).replace(/^Queued FYI · /, '')))].map((h) => '• ' + h.slice(0, 150));
  const pm = process.env.DISCORD_PM_WEBHOOK;
  if (pm) {
    let buf = `🗒️ **Updates, nothing needed from you (${lines.length})**`;
    for (const l of lines) { if ((buf + '\n' + l).length > 1900) { await fetch(pm, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: buf, flags: 4, allowed_mentions: { parse: [] } }) }); buf = ''; } buf += (buf ? '\n' : '') + l; }
    if (buf) await fetch(pm, { method: 'POST', headers: { 'content-type': 'application/json' }, body: JSON.stringify({ content: buf, flags: 4, allowed_mentions: { parse: [] } }) });
  }
  for (const p of rows) await notion('PATCH', `/pages/${p.id}`, { properties: { Event: { title: [{ type: 'text', text: { content: plain(p.properties?.Event).replace(/^Queued FYI/, 'FYI sent').slice(0, 200) } }] } } }).catch(() => {});
  return lines.length;
}

export async function discord(content, channel = 'scripts', opts = {}) {
  if (channel === 'pm' && !opts.now) {
    try {
      if (isFyi(content)) return await queueFyi(content);
      if (await postedRecently(content)) return true;
    } catch (e) { console.error('pm alert routing', e.message); }
  }
  // Pings that need Harsh or Pratham also go to their WhatsApp (the forward list decides which ones)
  if (channel === 'pm' || channel === 'log') { try { const W = await import('./whatsapp.js'); await W.forward(content); } catch (e) { console.error('WhatsApp forward failed', e.message); } }
  // #pm-alerts carries prices, payments and contracts, so it never falls back to the script writer's channel:
  // with no DISCORD_PM_WEBHOOK those alerts go to WhatsApp only
  const pm = process.env.DISCORD_PM_WEBHOOK;
  if (channel === 'log' && !process.env.DISCORD_LOG_WEBHOOK) return true;
  const hook = channel === 'pm' ? pm : channel === 'log' ? process.env.DISCORD_LOG_WEBHOOK : process.env.DISCORD_SCRIPTS_WEBHOOK;
  if (!hook) return false;
  // Only Harsh is tagged in the brand-scripts channel now (Nov 25); the script writer still reads it but isn't pinged
  // (opts.tag: an alert that needs Harsh himself, the trial reel winners in #pm-alerts, Dec 28)
  const who = channel === 'scripts' || opts.tag ? await tagId() : null;
  if (who) content = String(content).split(TAG_TEXT).join(`<@${who}>`);
  if (channel === 'scripts') {
    const kept = forScriptWriter(content);
    // Nothing vanishes silently (CapCut x Chris, Nov 17: the hook note was dropped and nobody knew). Whatever the money
    // or contract filter holds back goes to Harsh, who decides if the script writer needs it.
    const keptSet = new Set(kept.split('\n'));
    const held = content.split('\n').slice(1).filter((l) => l.trim() && !keptSet.has(l));
    if (held.length) await discord(`🙈 **Held back from the script writer's message** (money or contract filter). If he needs any of this, tell him yourself:\n${held.map((l) => `> ${l.slice(0, 300)}`).join('\n')}\n_From: ${String(content.split('\n')[0]).slice(0, 150)}_`, 'pm', { now: true }).catch(() => {});
    content = kept;
  }
  const res = await fetch(hook, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ content: content.slice(0, 1990), flags: 4, allowed_mentions: { users: who ? [who] : [] } }),
  });
  return res.ok;
}

// One compact message: bold headline, at most two short bullets, one link.
export function card(headline, lines = [], link, linkText = 'Open deal') {
  const bullets = (lines || []).filter(Boolean).slice(0, 2).map((l) => '• ' + String(l).replace(/\s+/g, ' ').slice(0, 160));
  return [`**${headline}**`, ...bullets, link ? `→ [${linkText}](${link})` : ''].filter(Boolean).join('\n');
}
// Harsh, Nov 25: brand-script pings (new deal, brief, script changes, on hold) tag Harsh, not the script writer.
// SCRIPTS_TAG_DISCORD_ID in Vercel wins; otherwise Harsh's id is looked up in the server once and cached.
// tag() writes a placeholder and discord() swaps it for the real mention before posting.
const TAG_TEXT = '@Harsh';
export const tag = () => (process.env.SCRIPTS_TAG_DISCORD_ID ? `<@${process.env.SCRIPTS_TAG_DISCORD_ID}>` : TAG_TEXT);
let tagIdCache = null;
async function tagId() {
  if (process.env.SCRIPTS_TAG_DISCORD_ID) return process.env.SCRIPTS_TAG_DISCORD_ID;
  if (tagIdCache) return tagIdCache;
  const tok = process.env.DISCORD_BOT_TOKEN, guild = process.env.DISCORD_GUILD_ID;
  if (!tok) return null;
  const api = (path) => fetch('https://discord.com/api/v10' + path, { headers: { authorization: 'Bot ' + tok } }).then((r) => (r.ok ? r.json() : null)).catch(() => null);
  const isHarsh = (u = {}, nick = '') => !u.bot && [u.global_name, u.username, nick].some((n) => /^harsh\b/i.test(String(n || '').trim()));
  if (guild) {
    const found = await api(`/guilds/${guild}/members/search?query=harsh&limit=10`);
    const m = (Array.isArray(found) ? found : []).find((x) => isHarsh(x.user, x.nick));
    if (m) return (tagIdCache = m.user.id);
  }
  // Fallback: someone called Harsh who wrote in the brand-scripts channel
  const hook = process.env.DISCORD_SCRIPTS_WEBHOOK;
  const info = hook ? await fetch(hook).then((r) => (r.ok ? r.json() : null)).catch(() => null) : null;
  const msgs = info?.channel_id ? await api(`/channels/${info.channel_id}/messages?limit=100`) : null;
  const a = (Array.isArray(msgs) ? msgs : []).map((x) => x.author || {}).find((u) => isHarsh(u));
  return a ? (tagIdCache = a.id) : null;
}

export async function log({ event, outcome, email, x, deal, details, usage, cost, creator, side, area, source }) {
  const rt = (s) => [{ type: 'text', text: { content: String(s || '').slice(0, 1900) } }];
  const props = {
    Event: { title: rt(event.slice(0, 120)) },
    Time: { date: { start: new Date().toISOString() } },
    Area: { select: { name: area || 'Brand deals' } },
    Outcome: { select: { name: outcome } },
    Source: { select: { name: source || 'noocapcollab' } },
    Rule: { rich_text: rt('Brief catcher' + (x?.reason ? ': ' + x.reason : '') + (x?.we_owe ? ` || We owe: ${x.we_owe}` : '') + (x && x.needs_reply === false && !x.we_owe && x.from_role === 'brand' ? ' || No reply needed' : '')) },
    Details: { rich_text: rt(details) },
    'Message ID': { rich_text: rt(email.messageId || '') },
    Model: { select: { name: usage ? 'Haiku' : 'None' } },
    'Approved By': { select: { name: 'Auto' } },
  };
  if (usage) {
    props['Tokens In'] = { number: (usage.input_tokens || 0) + (usage.cache_read_input_tokens || 0) + (usage.cache_creation_input_tokens || 0) };
    props['Tokens Out'] = { number: usage.output_tokens || 0 };
    props['Cost USD'] = { number: cost || 0 };
  }
  if (creator) props.Creator = { select: { name: creator } };
  if (deal?.id) props.Deal = { relation: [{ id: deal.id }] };
  // Thread memory: every email the PM sees is kept with its thread and date, so it can tell which message is the latest
  if (email?.threadId) props['Thread ID'] = { rich_text: rt(email.threadId) };
  const when = Date.parse(email?.date || '');
  if (Number.isFinite(when)) props['Email Date'] = { date: { start: new Date(when).toISOString() } };
  const fromSide = side || (x?.from_role === 'brand' ? 'brand' : ['creator', 'noocap'].includes(x?.from_role) ? 'ours' : /noocapcollab/i.test(email?.from || '') ? 'ours' : null);
  if (fromSide) props['From Side'] = { select: { name: fromSide } };
  try {
    await notion('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: DS.agentLog }, properties: props });
  } catch (e) {
    console.error('AGENT LOG write failed', e.message);
  }
}

// "When can we expect the script / first draft / posting date?" and "could you share your timeline?"
// The day a video must be ready for the brand: 4 days before its publish deadline (Harsh, Nov 19)
export const READY_DAYS_BEFORE = 4;
export function readyBy(deadline) {
  const m = /^(\d{4})-(\d{2})-(\d{2})/.exec(String(deadline || ''));
  if (!m) return null;
  const d = new Date(Date.UTC(+m[1], +m[2] - 1, +m[3]));
  const r = new Date(d.getTime() - READY_DAYS_BEFORE * 864e5);
  const lab = (x) => x.toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });
  return { ready: r.toISOString().slice(0, 10), readyLabel: lab(r), deadline: d.toISOString().slice(0, 10), deadlineLabel: lab(d) };
}
export const asksForDate = (q) => /\bwhen\b|\bwhat\s+(date|day|time)\b|\btimeline\b|\b(eta|deadline|turnaround)\b|\bhow\s+(long|soon)\b|\bexpect\b[^?]{0,80}\b(script|draft|video|cut|post|publish|live)/i.test(String(q || ''));

// A brief email that also asks something ("when can we expect the script?") still needs an answer:
// draft a reply for Harsh, marked Needs you, since only he can promise a date
// The brand's newest message only. Zoho Mail quotes the history as "---- On Tue, 17 Nov 2026 16:13:51 +0800 Alisa <…>
// wrote ---" (no colon), and Outlook in Chinese as "发件人:". System check Nov 19 (CapCut x Brad): neither was cut, so the
// question picked up was Alisa's Nov 17 "continue with the original brief?" from the quoted history, and the reply
// answered it while her newest email asked when Brad's video can be produced.
// Gmail also wraps a long header so "wrote:" sits on its own line, and a quoted line (">") is never the brand's own words
// (Fotor x Duncan, Nov 19: our quoted "Could you share the brief and the contract?" was shown as Fotor's question).
// AliMail (GeeLark x Brad, Dec 22 morning check) quotes the history under a long dash rule as "From:Ninja Ai Tools <…>"
// with no space after the colon, so our own quoted "Could you share the brief and the contract?" reached Harsh as
// GeeLark's question. "From:" followed straight by a name also starts the history.
export function latestPart(text) {
  return String(text || '').split(/\r?\n\s*(?:-{2,}\s*)?On [^\n]{4,200}(?:\r?\n[^\n]{0,120})?wrote\s*(?::|-{2,})|\r?\n\s*-{2,}\s*Original Message|\r?\n\s*From:\s*(?=\S)|\r?\n\s*发件人\s*[:：]|\r?\n\s*>/i)[0];
}
// What the brand asks in its newest message: real questions, and requests written without a "?" ("If not please tell us
// your earliest timeline for the video", "Just checking in to see if the video can be produced within this week").
export function brandAsks(latest) {
  // A help-link label is no question: GeeLark's brief listed "How to use the eVoucher code? https://…" and "How to get
  // your own GeeLark affiliate link? https://…", and both reached Harsh as questions to answer (GeeLark x Brad, Dec 22
  // morning check). A "How to / What is …?" heading followed straight by a link is dropped before the links go.
  const unlabelled = String(latest || '').replace(/(^|\n)[\s*•\-–]*(?:how|what|where|why|when) (?:to|is|are|does|do i)\b[^?\n]{0,200}\?[\s<]*(?=https?:\/\/)/gi, '$1');
  // a link wrapped across lines leaves its tail ("d/12PP…/edit?usp=drivesdk") behind, which is no question (Luma AI x Lindsay, Nov 19)
  const flat = unlabelled.split(/\r?\n/).filter((l) => !/^\s*>/.test(l)).join('\n').replace(/https?:\/\/\S+/g, ' ').replace(/\S*\/\S*\?\S*/g, ' ').replace(/\s*\n+\s*/g, '. ').replace(/\s+/g, ' ');
  // System check Dec 10 (KooKo AI x Valeri): the brief's content guide line "Pose the exact question viewers ask
  // themselves: \"How do I actually [ACHIEVE GOAL]?\"" reached Harsh as a question to answer. A sample line for the video
  // (a [PLACEHOLDER], or what viewers / the audience ask) is creative direction for the script writer, not a question to us.
  const guideLine = (q) => /\[[A-Z][A-Z0-9 _/&'-]{2,}\]|\b(?:viewers?|audience|followers|people|users) (?:ask|wonder|are asking)\b|^\W*(?:pose|hook|e\.g\.?|example|ask (?:the )?(?:viewers?|audience))\b/i.test(q);
  const qs = (flat.match(/[^.?!]{8,300}\?/g) || []).map((q) => q.trim()).filter((q) => !guideLine(q));
  const asks = (flat.match(/[^.?!]{8,300}[.!]/g) || []).map((q) => q.trim().replace(/[.!]$/, ''))
    // only requests for a date or timeline: a closing "let us know if you have any questions" is not an ask
    .filter((q) => /\b(?:please|kindly)\s+(?:tell|let|share|confirm|send|advise|update)\b|\blet us know\b|\bchecking in to see (?:if|whether|when)\b/i.test(q)
      && (asksForDate(q) || /\bwithin (?:this|the next|next) (?:week|few days)\b|\b(?:this|next) week\b/i.test(q)));
  return [...qs, ...asks].slice(0, 3);
}

// What Harsh is asked for when a brief email also asks something. A date question must never hide another ask in the
// same email: Squarespace x Duncan, Dec 3 (system check): "Could you also send the email Duncan would like to use for
// Forma? Once he's added, please confirm when ..." reached Harsh as "the dates to give them: Once he's added, please
// confirm when", so the account email the brand really asked for was never named. Other questions come first.
export function infoNeed(qs) {
  const dateQs = (qs || []).filter(asksForDate);
  const others = (qs || []).filter((q) => !asksForDate(q));
  const parts = [];
  if (others.length) parts.push(`an answer to: ${others.join(' ').slice(0, 200)}`);
  if (dateQs.length) parts.push(`the dates to give them: ${dateQs.join(' ').slice(0, others.length ? 120 : 200)}`);
  return parts.join(' · and ');
}

async function answerQuestions(deal, email) {
  const latest = latestPart(email.text);
  const qs = brandAsks(latest);
  if (!qs.length || !deal?.id) return '';
  const { pendingDraft } = await import('./outbox.js');
  if (await pendingDraft(deal.id, 'Reply')) return ' · question noted (a reply is already waiting in Approvals)';
  // A brand asking WHEN (script, draft, posting date) is Harsh's call: ask him on WhatsApp and draft from his answer,
  // never a draft with a "[DATE]" gap (rule 4; Manyfast x Chris, Nov 13: "we will share the script, video draft, and
  // proposed publication date on [DATE]" with an empty Cc; Teamily, SpeakOn and nine more before it, system check)
  const dateQs = qs.filter(asksForDate);
  if (dateQs.length) {
    const sender = (String(email.from || '').match(/[\w.+-]+@[\w.-]+\.\w+/) || [])[0] || '';
    const ask = { dealId: deal.id, brand: deal.brand, creator: deal.creator, need: infoNeed(qs), threadId: email.threadId || deal.threadId || '', messageRfc: email.messageId || deal.messageRfc || '', subject: deal.threadSubject || String(email.subject || '').replace(/^\s*(re:\s*)+/i, ''), brandEmail: sender && sender.toLowerCase() === String(deal.brandEmail || '').toLowerCase() ? sender : deal.brandEmail || sender, theirMessage: latest.slice(0, 1500) };
    try { const W = await import('./whatsapp.js'); await W.askForInfo(ask); } catch (e) { console.error('date ask', e.message); }
    return ' · they asked for dates: Harsh asked on WhatsApp (no draft with a gap)';
  }
  // Any other question is Harsh's too: an AI reply drafted before he answers was rejected almost every time and paid for
  // twice (writer and second reader). Ask him on WhatsApp; his answer becomes the draft (Harsh, Nov 20: "drafting mails of no use").
  const sender = (String(email.from || '').match(/[\w.+-]+@[\w.-]+\.\w+/) || [])[0] || '';
  const ask = { dealId: deal.id, brand: deal.brand, creator: deal.creator, need: `an answer to: ${qs.join(' ').slice(0, 200)}`, threadId: email.threadId || deal.threadId || '', messageRfc: email.messageId || deal.messageRfc || '', subject: deal.threadSubject || String(email.subject || '').replace(/^\s*(re:\s*)+/i, ''), brandEmail: sender && sender.toLowerCase() === String(deal.brandEmail || '').toLowerCase() ? sender : deal.brandEmail || sender, theirMessage: latest.slice(0, 1500) };
  try { const W = await import('./whatsapp.js'); await W.askForInfo(ask); } catch (e) { console.error('question ask', e.message); }
  return ' · they asked a question: Harsh asked on WhatsApp (the reply is drafted from his answer)';
}

// ---------- main ----------
export async function handleBriefEmail(email) {
  const gate = looksLikeBrief(email);
  if (!gate.ok) return { action: 'skipped', why: gate.why };
  if (await alreadyHandled(email.messageId)) return { action: 'skipped', why: 'already handled' };

  const deals = await openDeals();
  const allLinks = [...new Set(((email.text || '') + ' ' + (email.html || '')).match(LINK_RE) || [])].filter((u) => DOC_LINK.test(u));
  let docText = null;
  for (const u of allLinks.slice(0, 2)) { docText = await readDocLink(u); if (docText) break; }

  const { data: x, usage } = await extract(email, deals, docText);
  const cost = costOf(usage);

  if (!x.is_brief || x.confidence === 'low') {
    await log({ event: `Not a brief: ${email.subject || ''}`, outcome: 'Skipped', email, x, details: x.reason, usage, cost });
    return { action: 'skipped', why: 'AI: not a brief', reason: x.reason };
  }

  return fileBrief({ email, x, deals, allLinks, docText, usage, cost });
}

// "Send to script writer" button: Harsh decides a brand message is a brief even if the PM didn't file it as one.
// text = the brand's message ("From: ...\nDate: ...\n\nbody", as stored on a draft's Context).
export async function briefFromText({ text, subject, dealId, threadId, creator, channel }) {
  const m = String(text || '').match(/^From:\s*(.*)\nDate:\s*(.*)\n\n([\s\S]*)$/);
  const email = {
    from: m ? m[1] : '', subject: subject || '', text: m ? m[3] : String(text || ''), html: '',
    date: new Date().toISOString(), // filed now, so the "old email" guard never skips it
    messageId: `manual-brief-${Date.now()}`, threadId: threadId || '', attachments: [],
  };
  if (!email.text.trim()) throw new Error('There is no brand message on this email to file as a brief.');
  const deals = await openDeals();
  const deal = dealId ? deals.find((d) => d.id === dealId) || null : null;
  const allLinks = [...new Set(email.text.match(LINK_RE) || [])].filter((u) => DOC_LINK.test(u));
  let docText = null;
  for (const u of allLinks.slice(0, 2)) { docText = await readDocLink(u); if (docText) break; }
  const { data: x, usage } = await extract(email, deals, docText);
  x.is_brief = true; x.confidence = 'high';
  if (channel) x.channel = channel;
  // A creator confirmed by a person (WhatsApp forward, Approvals button) wins over the AI's guess, and so does the deal
  // it picks: a deal of another creator with the same brand is not this one
  if (!deal && creator) {
    x.creator = creator;
    const d = x.deal_number ? deals[x.deal_number - 1] : null;
    if (d && CREATOR_KEY(d.creator || '') !== CREATOR_KEY(creator)) x.deal_number = null;
  }
  return fileBrief({ email, x, deals, deal, allLinks, docText, usage, cost: costOf(usage) });
}

// Files a brief once the email has been read. Also used by the inbox brain.
// Boards are planned month by month: the team pre-makes empty rows tagged with the month (MONTH = "SEPTEMBER").
// A new brand deal fills the first empty row of this month so it sits right under the last planned video.
// If there's no empty row left, a new card is created with the month set so it still shows in the month's view.
const MONTHS = ['JANUARY', 'FEBRUARY', 'MARCH', 'APRIL', 'MAY', 'JUNE', 'JULY', 'AUGUST', 'SEPTEMBER', 'OCTOBER', 'NOVEMBER', 'DECEMBER'];
export const monthLabel = (d = todayIST()) => MONTHS[Number(String(d).slice(5, 7)) - 1];

// Boards name their month tabs differently (SEPTEMBER, SEPT-OCT, AUGUST-SEPT...). Use the board's own option:
// one that starts with this month first, then any that contains it, else the plain month name.
export function monthOption(options, full) {
  const ab = full.slice(0, 3);
  const toks = (n) => String(n).toUpperCase().split(/[^A-Z]+/).filter(Boolean);
  const names = options.map((o) => o.name);
  const starts = names.filter((n) => toks(n)[0]?.startsWith(ab));
  const has = names.filter((n) => toks(n).some((t) => t.startsWith(ab)));
  return starts[starts.length - 1] || has[has.length - 1] || full;
}

// Pure. The month tab most of the newest cards use (ties go to the newest).
export function workingMonth(labels = []) {
  const n = {};
  for (const l of labels.filter(Boolean)) n[l] = (n[l] || 0) + 1;
  const best = Object.entries(n).sort((a, b) => b[1] - a[1] || labels.indexOf(a[0]) - labels.indexOf(b[0]))[0];
  return best ? best[0] : null;
}

export async function placeCard({ ds, schema, titleName, props, body }) {
  const monthEntry = Object.entries(schema).find(([n, v]) => lc(n) === 'month' && v.type === 'select');
  if (monthEntry) {
    // The month tab the team is working in right now is the one they pre-made empty rows in (Brad's "SEPTEMBER" tab
    // still holds his October videos). The calendar month is only the fallback when a board has no empty rows.
    let label = null;
    // First the tab the newest real cards (titled, made in the last 3 weeks) sit in: an old empty "MAY" row on Brad's
    // board sent GeeLark x Brad into MAY while all his December work is under SEPTEMBER (Harsh, Dec 23)
    try {
      const since = new Date(Date.now() - 21 * 864e5).toISOString();
      const until = new Date(Date.now() + 21 * 864e5).toISOString();
      const postProp = Object.entries(schema).find(([n, v]) => /^post date$/i.test(n.trim()) && v.type === 'date')?.[0];
      // Cards are often old pre-made rows filled in, so their created time says nothing: the post date does
      const when = postProp ? [{ property: postProp, date: { on_or_after: since.slice(0, 10) } }, { property: postProp, date: { on_or_before: until.slice(0, 10) } }] : [{ timestamp: 'created_time', created_time: { on_or_after: since } }];
      const r = await notion('POST', `/data_sources/${ds}/query`, { page_size: 15, filter: { and: [{ property: titleName, title: { is_not_empty: true } }, { property: monthEntry[0], select: { is_not_empty: true } }, ...when] }, sorts: [{ timestamp: 'last_edited_time', direction: 'descending' }] });
      label = workingMonth((r.results || []).map((pg) => pg.properties?.[monthEntry[0]]?.select?.name));
    } catch { /* fall back */ }
    if (!label) try {
      const r = await notion('POST', `/data_sources/${ds}/query`, { page_size: 25, filter: { and: [{ property: titleName, title: { is_empty: true } }, { property: monthEntry[0], select: { is_not_empty: true } }] }, sorts: [{ timestamp: 'created_time', direction: 'descending' }] });
      label = (r.results || []).map((pg) => pg.properties?.[monthEntry[0]]?.select?.name).find(Boolean) || null;
    } catch { /* fall back */ }
    if (!label) label = monthOption(monthEntry[1].select?.options || [], monthLabel());
    props[monthEntry[0]] = { select: { name: label } };
    try {
      const res = await notion('POST', `/data_sources/${ds}/query`, {
        page_size: 1,
        filter: { and: [{ property: monthEntry[0], select: { equals: label } }, { property: titleName, title: { is_empty: true } }] },
        sorts: [{ timestamp: 'created_time', direction: 'ascending' }],
      });
      const blank = (res.results || [])[0];
      if (blank) {
        const page = await notion('PATCH', `/pages/${blank.id}`, { properties: props });
        if (body?.length) await notion('PATCH', `/blocks/${blank.id}/children`, { children: body });
        return page;
      }
    } catch { /* fall back to a new card */ }
  }
  return notion('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: ds }, properties: props, ...(body?.length ? { children: body } : {}) });
}

// Is this email from the people on that deal? Same Gmail thread, or the sender's company is the deal's brand contact
// or in its Thread CC. A brand name plus the creator is not enough: CapCut x Chris runs through two agencies, and Mia
// at GrowMaxValue's new CapCut brief (own thread, signed contract) was filed as a brief update on the other agency's
// CapCut x ChatGPT deal (Nov 5). A deal with no email thread (WhatsApp, added by hand) can still take it.
const FREE_MAIL = /^(gmail|googlemail|outlook|hotmail|live|yahoo|icloud|me|aol|proton|protonmail|pm|zoho|gmx|mail)\.[a-z.]{2,6}$/i;
export function sameDealParty(deal, email) {
  if (!deal || !email) return false;
  if (email.threadId && deal.threadId && deal.threadId === email.threadId) return true;
  if (!deal.threadId) return true;
  const addr = (String(email.from || '').match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/) || [''])[0].toLowerCase();
  if (!addr) return false;
  // The company is the name before its suffix, whatever the TLD: houseofmarketers.co.uk, .com and .legal are one agency
  // (Runway AI x Chris, Nov 20: the e-sign notice from agreements@houseofmarketers.legal opened duplicate deal BD-97).
  // The last two labels gave "co.uk" for every UK address, so all .co.uk senders matched each other.
  const key = (a) => { const d = a.split('@')[1] || ''; if (FREE_MAIL.test(d)) return a; const p = d.split('.'); let i = p.length - 2; if (i > 0 && p[p.length - 1].length === 2 && /^(co|com|net|org|ac|gov|edu|ltd|plc)$/.test(p[i])) i--; return p[Math.max(0, i)]; };
  const mine = key(addr);
  const theirs = String(`${deal.brandEmail || ''},${deal.threadCc || ''}`).match(/[\w.+-]+@[\w-]+(?:\.[\w-]+)+/g) || [];
  return theirs.some((a) => key(a.toLowerCase()) === mine);
}

// Which reply date a filed brief stamps on its deal. Bug hunter Dec 27 (lesson "The creator's team handing a deal over is
// our email, never the brand's"): LitMedia x Duncan, Dec 26: Duncan's team (collab@buildroom.ai) looped noocapcollab into
// Erica's thread with the brief, and fileBrief stamped it as Last Brand Reply, so the deal read as the brand having
// written last (rule 127). Our side (noocapcollab, a creator domain, one of our people, or a creator/noocap reader role)
// stamps Last Our Reply; a WhatsApp-forwarded brief stamps nothing. Pure.
export function briefReplyStamp(email = {}, x = {}, deal = {}) {
  if (x?.channel === 'WhatsApp' || deal?.channel === 'WhatsApp') return null;
  const t = Number.isFinite(Date.parse(email?.date || '')) ? Date.parse(email.date) : Date.now();
  const from = String(email?.from || '');
  const doms = String(CREATOR_DOMAINS_ALL).split(',').map((p) => (p.split(':')[0] || '').trim().toLowerCase()).filter(Boolean);
  const addr = (from.match(/[\w.+-]+@[\w.-]+\.\w+/) || [])[0]?.toLowerCase() || '';
  const ours = ['creator', 'noocap'].includes(x?.from_role) || /noocapcollab/i.test(addr || from) || isOurPerson(from)
    || (!!addr && doms.some((d) => addr.endsWith('@' + d) || addr.endsWith('.' + d)));
  return [ours ? 'Last Our Reply' : 'Last Brand Reply', istStamp(t)];
}

export async function fileBrief({ email, x, deals, deal: givenDeal, allLinks = [], docText = null, usage, cost }) {
  let deal = givenDeal || (x.deal_number ? deals[x.deal_number - 1] : null);
  // The AI matched by brand name, but the email comes from another company on another thread: a new deal
  if (!givenDeal && deal && !sameDealParty(deal, email)) { x.creator = x.creator || deal.creator; deal = null; x.deal_number = null; }
  const creator = deal?.creator || x.creator || null;
  const board = creator ? BOARDS.find((b) => CREATOR_KEY(b.creator) === CREATOR_KEY(creator)) : null;

  if (!board) {
    const msg = `📨 A brief arrived but I couldn't tell which creator it's for.\n**${email.subject || '(no subject)'}** from ${email.from || '?'}\nBrand: ${x.brand || '?'}. Please file it by hand or tell the PM in chat.`;
    await discord(msg, 'pm');
    await log({ event: `Brief needs a creator: ${x.brand || email.subject}`, outcome: 'Needs approval', email, x, details: msg, usage, cost });
    return { action: 'needs_help', why: 'no creator' };
  }

  const links = [...new Set([...(x.brief_links || []), ...allLinks])].slice(0, 8);

  // An old email (catch-up) never creates cards or pings the script writer: the team has almost certainly handled it already
  const ageH = email.date ? (Date.now() - Date.parse(email.date)) / 36e5 : 0;
  if (ageH > 36) {
    await log({ event: `Old brief recorded: ${x.brand || deal?.brand || email.subject}`, outcome: 'Skipped', email, x, deal, details: `Email is ${Math.round(ageH)}h old, no card created`, usage, cost, creator: board.creator });
    return { action: 'skipped', why: 'old brief, recorded only' };
  }

  // The team often makes the card themselves ("TRIPO 3D - HOLD FOR NOW"): reuse a live card named after the brand
  if (deal && !deal.linkedVideo) {
    const nb = String(x.brand || deal.brand || '').toLowerCase().replace(/\b(ai|inc|llc|ltd|app|the|team|io|hq)\b/g, '').replace(/[^a-z0-9]+/g, '');
    if (nb.length >= 3) {
      const pages = await queryAll(board.ds).catch(() => []);
      const live = pages.filter((p) => !p.in_trash && !p.archived).map((p) => ({ p, t: titleOf(p) || '', st: parseInt(plain(p.properties?.Status || p.properties?.status) || '0', 10) }))
        .filter(({ t, st }) => t.toLowerCase().replace(/[^a-z0-9]+/g, '').includes(nb) && st < 12);
      if (live.length) {
        const url = live.sort((a, b) => Date.parse(b.p.created_time) - Date.parse(a.p.created_time))[0].p.url;
        const ds = await schemaOf(DS.deals); const pp = {}; setIf(ds, pp, 'Linked Video', url);
        if (Object.keys(pp).length) await notion('PATCH', `/pages/${deal.id}`, { properties: pp }).catch(() => {});
        deal = { ...deal, linkedVideo: url };
      }
    }
  }

  if (deal && x.channel && deal.channel !== x.channel) {
    try { const ds = await schemaOf(DS.deals); const pp = {}; setIf(ds, pp, 'Channel', x.channel); if (Object.keys(pp).length) await notion('PATCH', `/pages/${deal.id}`, { properties: pp }); deal = { ...deal, channel: x.channel }; } catch { /* keep going */ }
  }
  // Numbered briefs for a package ("Second brief: <link>", "Third brief: <link>"): each link goes on its own card,
  // and a card whose script was already written gets "Brief changed" so the script writer redoes it from the right
  // brief (CapCut x Chris, Nov 14: all three cards carried video 1's brief and the scripts for 2 and 3 were written from it)
  const numbered = numberedBriefs(`${email.subject || ''}\n${email.text || ''}`);
  if (deal && numbered.length) {
    const done = await putNumberedBriefs({ deal, board, numbered, email, x }).catch((e) => { console.error('numbered briefs', e.message); return null; });
    if (done?.length) {
      await discord(`${tag()} ✏️ **New briefs: ${deal.brand} × ${deal.creator}**\n${done.map((d) => `• Video ${d.n}: ${d.title} → brief set${d.rewrite ? ', script writer asked to redo the script (Brief changed)' : ''}`).join('\n')}`);
      await log({ event: `Briefs per video: ${deal.brand} × ${deal.creator}`, outcome: 'Rule', email, x, deal, details: done.map((d) => `#${d.n} ${d.url} ${d.link}${d.rewrite ? ' (Brief changed)' : ''}`).join('\n'), usage, cost, creator: deal.creator });
      return { action: 'numbered_briefs', cards: done.map((d) => d.url) };
    }
  }
  // Updated brief for a deal that already has a video: add to that page instead of making a new one.
  const videoMatch = deal?.linkedVideo && String(deal.linkedVideo).match(/([0-9a-f]{32})(?:\?|$)/i);
  // A brief for the NEXT video (second reel of a package, a repeat collaboration) gets its own card: never pile it onto
  // the first video's card, which is filmed, posted or on its way out (SpeakOn reel 2 landed on reel 1's page, Nov 3)
  let linkedStatus = 0;
  let repeatOf = null;
  if (videoMatch) { try { const vp = await notion('GET', `/pages/${videoMatch[1]}`); linkedStatus = parseInt(plain(vp.properties?.Status || vp.properties?.status) || '0', 10) || 0; } catch { /* treat as unknown */ } }
  if (isNextVideo(x, linkedStatus)) {
    // Reel 2's card may already exist (made when the deal came in for several reels): the brief goes there
    const nb = String(x.brand || deal.brand || '').toLowerCase().replace(/\b(ai|inc|llc|ltd|app|the|team|io|hq)\b/g, '').replace(/[^a-z0-9]+/g, '');
    const waiting = nb.length >= 3 ? (await queryAll(board.ds).catch(() => [])).filter((p) => !p.in_trash && !p.archived && p.id.replace(/-/g, '') !== videoMatch[1])
      .map((p) => ({ p, t: titleOf(p) || '', st: parseInt(plain(p.properties?.Status || p.properties?.status) || '0', 10) }))
      .filter(({ t, st }) => t.toLowerCase().replace(/[^a-z0-9]+/g, '').includes(nb) && st > 0 && st <= 5)
      .sort((a, b) => Date.parse(a.p.created_time) - Date.parse(b.p.created_time)) : [];
    deal = { ...deal, linkedVideo: waiting[0]?.p.url || '' };
    // A repeat campaign on a deal that is already posted, invoiced or paid (ElevenLabs x Duncan: November's Huedini brief
    // came in the October thread, Oct 30, and was folded into October's invoiced deal, so the script never went out):
    // it gets a deal of its own, so the script is flagged and sent and October's invoice keeps being chased on its own
    if (!waiting[0] && ['Posted', 'Invoiced', 'Paid'].includes(deal.stage)) { repeatOf = deal; deal = null; }
  }
  const target = deal?.linkedVideo && String(deal.linkedVideo).match(/([0-9a-f]{32})(?:\?|$)/i);
  if (deal && target && (x.is_update || deal.linkedVideo)) {
    const pageId = target[1];
    if (!videoMatch || videoMatch[1] !== pageId) { try { const ds = await schemaOf(DS.deals); const pp = {}; setIf(ds, pp, 'Linked Video', deal.linkedVideo); if (Object.keys(pp).length) await notion('PATCH', `/pages/${deal.id}`, { properties: pp }); } catch { /* the brief still lands on the card */ } }
    const uploads = [], fileNames = [];
    for (const a of cardFiles(email.attachments)) { const id = await uploadToNotion(a); if (id) { uploads.push(id); fileNames.push(a.filename); } }
    // No file in this email: bring the brief PDF the brand attached earlier in the thread (it may have come in an email
    // that was held), unless the card already has it
    if (!uploads.length && email.threadId) {
      try {
        const kids = await notion('GET', `/blocks/${pageId}/children?page_size=100`);
        const onCard = JSON.stringify(kids.results || []);
        const { threadBriefFiles } = await import('./gmailfiles.js');
        for (const a of cardFiles(await threadBriefFiles(email.threadId))) { if (onCard.includes(a.filename)) continue; const id = await uploadToNotion(a); if (id) { uploads.push(id); fileNames.push(a.filename); } }
      } catch (e) { console.error('thread brief pdf', e.message); }
    }
    const blocks = pageBody({ x, email, links, uploads, docText, heading: `📋 Brief update ${todayIST()} from ${x.brand || deal.brand}` });
    await notion('PATCH', `/blocks/${pageId}/children`, { children: blocks });
    // The next reel's card was made with no POST DATE, so it never showed on the creator's calendar (SpeakOn x Chris (2),
    // Nov 5). When its brief lands, it gets the brand's go-live date, else the usual brief + 6 days, like a new card.
    try {
      const card = await notion('GET', `/pages/${pageId}`);
      const dp = Object.entries(card.properties || {}).find(([n, v]) => v.type === 'date' && /post/i.test(n) && !/posted/i.test(n));
      if (dp && !dp[1].date?.start) {
        const briefDay = email.date && !Number.isNaN(Date.parse(email.date)) ? new Date(Date.parse(email.date) + 5.5 * 36e5).toISOString().slice(0, 10) : todayIST();
        await notion('PATCH', `/pages/${pageId}`, { properties: { [dp[0]]: { date: { start: x.go_live_date || sponsorPostDate(briefDay) } } } });
      }
    } catch (e) { console.error('card post date', e.message); }
    // The card was still waiting for this brief (Vmake AI x Lindsay, Dec 8: Bruce's PDF went inside the card but it stayed
    // at 2- Waiting For Brief with an empty Brief field, so nobody started the script): it moves to Script Draft and the
    // Brief field says where the brief is
    let started = false;
    try { started = await startWaitingCard(pageId, { links, fileNames }); } catch (e) { console.error('waiting card', e.message); }
    if (started) await log({ event: `Writer pinged: ${deal.brand} × ${deal.creator}`.slice(0, 120), outcome: 'Rule', email: { messageId: '' }, details: `Video: ${deal.linkedVideo} ${pageId}`, creator: deal.creator }).catch(() => {});
    await platformsIfEmpty(deal, x);
    if (started) await discord(`${tag()} 📝 **Brief in: ${deal.brand} × ${deal.creator}**, please start the script. The card moved to Script Draft.${fileNames.length ? `\n📎 Brief file on the card: ${fileNames.join(', ')}` : ''}\nNotion: ${deal.linkedVideo}`).catch(() => false);
    else await discord(`${tag()} ✏️ **Brief updated: ${deal.brand} × ${deal.creator}**\n${(x.summary || []).slice(0, 3).map((s) => '• ' + s).join('\n')}${uploads.length ? `\n📎 The brand's brief file is attached on the card (${uploads.length} file${uploads.length > 1 ? 's' : ''}), read it before writing.` : ''}\nNotion: ${deal.linkedVideo}`);
    const asked = await answerQuestions(deal, email).catch(() => '');
    await log({ event: `Brief updated: ${deal.brand} × ${deal.creator}`, outcome: 'Rule', email, x, deal, details: `Added to ${deal.linkedVideo}${asked}`, usage, cost, creator: deal.creator });
    return { action: 'updated', video: deal.linkedVideo, deal: deal.url };
  }

  // A live deal for this creator with the same brand contact is the deal, even on another Gmail thread: ZeroPulp x Duncan,
  // Dec 22: Duncan's team looped us into Mark's second thread, the PM opened a duplicate deal (BD-121) and a second card,
  // pinged the writer again and auto-sent Mark "could you share the brief and the contract" though his brief came on Dec 18
  // (BD-118; night system check). The brief is added to the existing deal's card instead, and no loop-in ask goes.
  if (!deal && !repeatOf) {
    const known = liveDealForContact(deals, [email.from, email.to, email.cc], board.creator);
    if (known) {
      deal = known;
      await log({ event: `Brief on a live deal from another thread: ${known.brand} × ${known.creator}`.slice(0, 120), outcome: 'Rule', email, x, deal: known, details: `Same brand contact ${known.brandEmail} as ${known.url}; no new deal opened (ZeroPulp x Duncan, Dec 22)`, creator: known.creator }).catch(() => {});
      if (deal.linkedVideo) return fileBrief({ email, x, deals, deal, allLinks, docText, usage, cost });
    }
  }
  // No matching deal: create one so nothing is lost, flagged for Harsh to check.
  let createdDeal = false;
  if (!deal) {
    const dealSchema = await schemaOf(DS.deals);
    const props = { 'Brand Name': { title: [{ type: 'text', text: { content: (x.brand || repeatOf?.brand || 'Unknown brand').slice(0, 200) } }] } };
    setIf(dealSchema, props, 'Creator', board.creator);
    setIf(dealSchema, props, 'Deal Stage', 'Brief Received');
    setIf(dealSchema, props, 'Deal Source', 'Auto-captured');
    setIf(dealSchema, props, 'Needs Check', true);
    // Where the brand is handled: a deal forwarded on WhatsApp is the creator's to run with the brand, so the PM never emails them
    setIf(dealSchema, props, 'Channel', x.channel || 'Email');
    setIf(dealSchema, props, 'Deliverables', x.deliverables);
    setIf(dealSchema, props, 'Deadline', x.go_live_date);
    // Where the video gets posted, from the brief (Harsh, Nov 26)
    if (dealSchema.Platforms && (x.platforms || []).length) props.Platforms = { multi_select: [...new Set(x.platforms)].map((name) => ({ name })) };
    // The creator's team forwarding or looping us in is never the brand: the brand is the outside address on the email
    // (HubSpot x Duncan, Nov 20: Duncan's collab@buildroom.ai became the Brand Email instead of piers@redthread.co)
    const { CREATOR_DOMAINS } = await import('./creatordomains.js');
    const sideDomains = String(CREATOR_DOMAINS).split(',').map((p) => (p.split(':')[0] || '').trim().toLowerCase()).filter(Boolean);
    const ourSide = (a) => /noocap/i.test(a) || sideDomains.some((d) => String(a).toLowerCase().endsWith('@' + d) || String(a).toLowerCase().endsWith('.' + d));
    const addrs = [email.from, email.to, email.cc].flatMap((v) => String(v || '').match(/[\w.+-]+@[\w.-]+\.\w+/g) || []);
    const fromEmail = addrs.find((a) => !ourSide(a) && !/^(no-?reply|donotreply|notifications?|mailer-daemon)@/i.test(a)) || null;
    setIf(dealSchema, props, 'Brand Email', repeatOf?.brandEmail || fromEmail);
    if (repeatOf) { setIf(dealSchema, props, 'Billing Details', repeatOf.billing); setIf(dealSchema, props, 'Notes', `Repeat campaign: new brief in the thread of the earlier ${repeatOf.brand} deal (${repeatOf.url}).`); }
    setIf(dealSchema, props, 'Thread ID', email.threadId);
    setIf(dealSchema, props, 'Message ID', email.messageId);
    setIf(dealSchema, props, 'Thread Subject', isBounceSubject(email.subject) ? null : threadSubject(email.subject));
    setIf(dealSchema, props, 'Thread CC', repeatOf?.threadCc || threadCcFrom(email));
    const page = await notion('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: DS.deals }, properties: props });
    deal = { id: page.id, url: page.url, brand: x.brand || repeatOf?.brand || 'Unknown brand', creator: board.creator, stage: 'Brief Received', agentNotes: '' };
    createdDeal = true;
  }

  // Create the video card
  const { title, titleName, schema } = await uniqueTitle(board.ds, `${deal.brand} × ${board.creator}`);
  const props = { [titleName]: { title: [{ type: 'text', text: { content: title } }] } };
  const statusProp = findProp(schema, 'status');
  if (statusProp) {
    const opts = statusProp[1].select?.options || statusProp[1].status?.options || [];
    const scriptGiven = x.script_provided && String(x.script_text || '').trim();
    const opt = opts.find((o) => parseInt(o.name, 10) === (scriptGiven ? 6 : SCRIPT_STATUS)); // 6- To Film when the script came with the brief
    if (opt) props[statusProp[0]] = statusProp[1].type === 'status' ? { status: { name: opt.name } } : { select: { name: opt.name } };
  }
  setSponsorType(schema, props);
  // The brand's own go-live date wins; otherwise the card posts 6 days after the brief came in
  const briefDay = email.date && !Number.isNaN(Date.parse(email.date)) ? new Date(Date.parse(email.date) + 5.5 * 36e5).toISOString().slice(0, 10) : todayIST();
  setIf(schema, props, 'post date', x.go_live_date || deal.deadline || sponsorPostDate(briefDay));
  const briefProp = Object.entries(schema).find(([n]) => lc(n) === 'brief');
  // The card's Brief field takes the brief document itself, not an assets folder (all links are on the page and in the ping)
  const mainLink = [...links].sort((a, b) => (/document|presentation|notion|feishu|larksuite/.test(b) ? 1 : 0) - (/document|presentation|notion|feishu|larksuite/.test(a) ? 1 : 0) || (/folders/.test(a) ? 1 : 0) - (/folders/.test(b) ? 1 : 0))[0];
  if (briefProp && mainLink) {
    if (briefProp[1].type === 'url') props[briefProp[0]] = { url: mainLink };
    else if (briefProp[1].type === 'rich_text') props[briefProp[0]] = { rich_text: [{ type: 'text', text: { content: links.join('\n') } }] };
  }
  const uploads = [];
  for (const a of cardFiles(email.attachments)) { const id = await uploadToNotion(a); if (id) uploads.push(id); }
  const brandNotes = await brandNotesForTeam(x.brand || deal?.brand), winners = await creatorWinners(deal?.creator || board?.creator);
  if (brandNotes.length || winners.length) (await import('./brain.js')).brainLog(`Script card for ${x.brand || deal?.brand} × ${deal?.creator || board?.creator} got ${brandNotes.length} notes from past work and ${winners.length} best hooks`).catch(() => {});
  const body = pageBody({ x, email, links, uploads, docText, brandNotes, winners });
  // A brand publish deadline means the video is ready for the brand 4 days before it, so there's room for their review,
  // a round of changes and posting on separate days (CapCut x Lindsay, Nov 19: three videos due by Nov 27)
  {
    const due = readyBy(x.go_live_date || deal.deadline);
    if (due) {
      if (schema['DUE DATE']) setIf(schema, props, 'DUE DATE', due.ready);
      body.unshift({ object: 'block', type: 'callout', callout: { rich_text: [{ type: 'text', text: { content: `Ready for the brand's review by ${due.readyLabel}. The brand's publish deadline is ${due.deadlineLabel}, and the video has to be done 4 days before it.` } }], icon: { type: 'emoji', emoji: '⏰' } } });
    }
  }
  const video = await placeCard({ ds: board.ds, schema, titleName, props, body });
  // A deal for several reels gets one card per reel from the start, so every reel moves through the board on its own
  const count = videoCount(x, deal);
  const extra = [];
  for (let i = 2; i <= count; i++) {
    try {
      const t = await uniqueTitle(board.ds, `${deal.brand} × ${board.creator}`);
      const p2 = { ...props, [titleName]: { title: [{ type: 'text', text: { content: t.title } }] } };
      const note = [{ object: 'block', type: 'callout', callout: { rich_text: [{ type: 'text', text: { content: `Reel ${i} of ${count} for this deal. The brief is the same as reel 1: ${video.url}` } }], icon: { type: 'emoji', emoji: '🎬' } } }];
      const v = await placeCard({ ds: board.ds, schema, titleName, props: p2, body: [...note, ...body] });
      extra.push(v.url);
    } catch (e) { console.error('extra reel card', e.message); }
  }

  // Update the deal
  const dealSchema = await schemaOf(DS.deals);
  const dprops = {};
  if (!createdDeal && (BEFORE_BRIEF.includes(deal.stage) || !deal.stage)) setIf(dealSchema, dprops, 'Deal Stage', 'Brief Received');
  setIf(dealSchema, dprops, 'Linked Video', video.url);
  // Only a real brand email counts as the brand writing: a brief the creator forwarded on WhatsApp is not one, and a
  // creator team's loop-in is our own email (LitMedia x Duncan, Dec 26)
  { const st = briefReplyStamp(email, x, deal); if (st) setIf(dealSchema, dprops, st[0], st[1]); }
  const scriptGiven = !!(x.script_provided && String(x.script_text || '').trim());
  if (scriptGiven && ['Inbound', 'Negotiating', 'Price Agreed', 'Signed', 'Brief Received', 'Script Sent', ''].includes(deal.stage || '')) { setIf(dealSchema, dprops, 'Deal Stage', 'Script Approved'); setIf(dealSchema, dprops, 'Script Approved Date', todayIST()); }
  setIf(dealSchema, dprops, 'Next Action', scriptGiven ? `${board.creator} filming (the brand sent the script)` : 'The script writer writing the script');
  setIf(dealSchema, dprops, 'Thread ID', email.threadId);
  setIf(dealSchema, dprops, 'Message ID', email.messageId);
  setIf(dealSchema, dprops, 'Thread Subject', isBounceSubject(email.subject) ? null : threadSubject(email.subject));
  setIf(dealSchema, dprops, 'Thread CC', threadCcFrom(email, deal.threadCc));
  setIf(dealSchema, dprops, 'Agent Notes', ((deal.agentNotes ? deal.agentNotes + '\n' : '') + `[${todayIST()}] Brief received, video card created, the script writer notified.`).slice(-1900));
  if (!deal.deliverables && x.deliverables) setIf(dealSchema, dprops, 'Deliverables', x.deliverables);
  if (dealSchema.Platforms && !(deal.platforms || []).length && (x.platforms || []).length) dprops.Platforms = { multi_select: [...new Set(x.platforms)].map((name) => ({ name })) };
  if (Object.keys(dprops).length) await notion('PATCH', `/pages/${deal.id}`, { properties: dprops });
  clearCache();

  // Tell the script writer
  const due = x.draft_due_date ? `\nScript due: ${x.draft_due_date}` : '';
  const live = x.go_live_date ? `\nGo live: ${x.go_live_date}` : '';
  const points = (x.summary || []).slice(0, 4).map((s) => '• ' + s).join('\n');
  const pinged = scriptGiven
    ? await discord(`📝 **New brand deal: ${deal.brand} × ${board.creator}** · no script needed\nThe brand sent the finished script, so it's on the card under Script and the card is at To Film.${due}${live}\nNotion: ${video.url}`)
    : await discord(`${tag()} 📝 **New brand deal: ${deal.brand} × ${board.creator}**${extra.length ? ` · ${extra.length + 1} reels` : ''}\nThe brief is in Notion, please start the script.${due}${live}\n${points}\n${briefLinkLines(links)}\nNotion: ${video.url}${extra.map((u, i) => `\nReel ${i + 2}: ${u}`).join('')}`);
  // A deal opened on its own from an email is Harsh's to check, so he hears it in #pm-alerts (never in the script writer's
  // channel). A deal a person filed (WhatsApp forward, the Approvals button) needs no warning.
  if (createdDeal && !/^manual-brief-/.test(String(email.messageId || ''))) await discord(`🆕 **New deal opened from a brief: ${deal.brand} × ${board.creator}**\n• No existing deal matched this brief, so I opened one (Needs Check). Add the rate and the brand's email.\n→ ${deal.url}`, 'pm').catch(() => {});

  await log({
    event: `Brief filed: ${deal.brand} × ${board.creator}`,
    outcome: createdDeal ? 'Needs approval' : 'Rule',
    email, x, deal, usage, cost, creator: board.creator,
    details: `Video: ${video.url}\nDeal: ${deal.url}${createdDeal ? ' (new, Needs Check)' : ''}\nthe script writer pinged: ${pinged ? 'yes' : 'no (DISCORD_SCRIPTS_WEBHOOK missing)'}`,
  });
  if (!createdDeal) await answerQuestions(deal, email).catch(() => '');
  return { action: 'filed', video: video.url, title, deal: deal.url, createdDeal, pinged, cost };
}

// More videos for a brand the creator already works with ("add 4 more videos of Higgsfield", WhatsApp, Nov 9): one
// card per video on the creator's board at Script Draft, sponsor, brief linked, post date set, then one message to
// The script writer with all of them. No deal row is touched, so nothing about money moves.
export async function addVideoCards({ creator, brand, videos = [] }) {
  const board = BOARDS.find((b) => lc(b.creator) === lc(creator));
  if (!board) throw new Error(`no board for ${creator}`);
  const made = [];
  const schema0 = await schemaOf(board.ds);
  const bp = Object.entries(schema0).find(([n]) => lc(n).trim() === 'brief' || lc(n).trim() === 'brand brief');
  for (const v of videos) {
    // A brief already on a card of this board is that video: never a second card for it (resent message, Nov 9)
    if (v.brief && bp && bp[1].type === 'url') {
      const hit = await notion('POST', `/data_sources/${board.ds}/query`, { page_size: 1, filter: { property: bp[0], url: { equals: v.brief } } }).catch(() => ({ results: [] }));
      const old = (hit.results || []).find((x) => !x.in_trash);
      if (old) { made.push({ title: titleOf(old) || v.title, url: old.url, post: null, brief: v.brief, existed: true }); continue; }
    }
    // A card already waiting for this brand's brief (made ahead when the deal was agreed, e.g. Higgsfield V3 and V4 for
    // Lindsay, Nov 11) takes the brief instead of a new card being made next to it
    if (v.brief && bp) {
      const key = lc(brand).replace(/[^a-z0-9]/g, '').slice(0, 6);
      const tn0 = Object.entries(schema0).find(([, x]) => x.type === 'title')?.[0];
      const sp0 = findProp(schema0, 'status');
      const waiting = tn0 && sp0 ? await notion('POST', `/data_sources/${board.ds}/query`, { page_size: 20, filter: { and: [{ property: tn0, title: { is_not_empty: true } }, { property: bp[0], [bp[1].type === 'url' ? 'url' : 'rich_text']: { is_empty: true } }] }, sorts: [{ timestamp: 'created_time', direction: 'ascending' }] }).catch(() => ({ results: [] })) : { results: [] };
      const slot = (waiting.results || []).find((x) => !x.in_trash && key && lc(titleOf(x)).replace(/[^a-z0-9]/g, '').includes(key) && /^\s*2\s*-/.test(plain(x.properties?.[sp0[0]]) || ''));
      if (slot) {
        const props = { [bp[0]]: bp[1].type === 'url' ? { url: v.brief } : { rich_text: [{ type: 'text', text: { content: v.brief } }] } };
        const opt = (sp0[1].select?.options || sp0[1].status?.options || []).find((o) => parseInt(o.name, 10) === SCRIPT_STATUS);
        if (opt) props[sp0[0]] = sp0[1].type === 'status' ? { status: { name: opt.name } } : { select: { name: opt.name } };
        // The brief is in, so the card gets its date now: the brand's post date, else the usual brief + 6 days
        // (Harsh, Nov 26: Higgsfield · Magi 2 for Lindsay got its brief with no POST DATE, "I'm tired of pointing this out")
        const day0 = /^\d{4}-\d{2}-\d{2}$/.test(String(v.post_date || '')) ? v.post_date : sponsorPostDate(todayIST());
        setIf(schema0, props, 'post date', day0);
        setSponsorType(schema0, props, slot.properties);
        await notion('PATCH', `/pages/${slot.id}`, { properties: props });
        made.push({ title: titleOf(slot), url: slot.url, post: day0, brief: v.brief });
        continue;
      }
    }
    let title = String(v.title || `${brand} × ${creator}`).trim();
    const bk = lc(brand).replace(/[^a-z0-9]/g, '').slice(0, 6);
    if (bk && !lc(title).replace(/[^a-z0-9]/g, '').includes(bk)) title = `${brand} · ${title}`;
    title = title.slice(0, 120);
    // No brief yet: the same card is not made twice when the message is sent again
    if (!v.brief) {
      const tn = Object.entries(schema0).find(([, x]) => x.type === 'title')?.[0];
      const hit = tn ? await notion('POST', `/data_sources/${board.ds}/query`, { page_size: 1, filter: { property: tn, title: { equals: title.toUpperCase() } } }).catch(() => ({ results: [] })) : { results: [] };
      const old = (hit.results || []).find((x) => !x.in_trash);
      if (old) { made.push({ title: titleOf(old) || title, url: old.url, post: null, brief: null, existed: true }); continue; }
    }
    const u = await uniqueTitle(board.ds, title.toUpperCase());
    const props = { [u.titleName]: { title: [{ type: 'text', text: { content: u.title } }] } };
    const statusProp = findProp(u.schema, 'status');
    if (statusProp) {
      const opt = (statusProp[1].select?.options || statusProp[1].status?.options || []).find((o) => parseInt(o.name, 10) === SCRIPT_STATUS);
      if (opt) props[statusProp[0]] = statusProp[1].type === 'status' ? { status: { name: opt.name } } : { select: { name: opt.name } };
    }
    setSponsorType(u.schema, props);
    // A card that comes with its brief always gets a POST DATE (brand's date, else brief + 6 days); one still waiting for
    // its brief gets it when the brief lands (Harsh, Nov 26)
    const day = /^\d{4}-\d{2}-\d{2}$/.test(String(v.post_date || '')) ? v.post_date : v.brief ? sponsorPostDate(todayIST()) : null;
    if (day) { setIf(u.schema, props, 'post date', day); if (u.schema['DUE DATE']) setIf(u.schema, props, 'DUE DATE', day); }
    const briefProp = Object.entries(u.schema).find(([n]) => lc(n).trim() === 'brief' || lc(n).trim() === 'brand brief');
    if (briefProp && v.brief) {
      if (briefProp[1].type === 'url') props[briefProp[0]] = { url: v.brief };
      else if (briefProp[1].type === 'rich_text') props[briefProp[0]] = { rich_text: [{ type: 'text', text: { content: v.brief } }] };
    }
    const body = !v.brief ? [{ object: 'block', type: 'callout', callout: { rich_text: [{ type: 'text', text: { content: `The brief for this video comes later from ${brand}. Start once it is added to this card.` } }], icon: { type: 'emoji', emoji: '⏳' } } }] : [{ object: 'block', type: 'callout', callout: { rich_text: [{ type: 'text', text: { content: `Brief from ${brand}: ` } }, { type: 'text', text: { content: v.brief, link: { url: v.brief } } }], icon: { type: 'emoji', emoji: '📋' } } }];
    const page = await placeCard({ ds: board.ds, schema: u.schema, titleName: u.titleName, props, body });
    made.push({ title: u.title, url: page.url, post: day, brief: v.brief || null });
  }
  const fresh = made.filter((m) => !m.existed);
  if (fresh.length) {
    const made = fresh;
    const fmt = (d) => (d ? new Date(d + 'T00:00:00Z').toLocaleDateString('en-GB', { weekday: 'short', day: 'numeric', month: 'short', timeZone: 'UTC' }) : 'no post date yet');
    await discord(`${tag()} 📝 **${made.length} new ${brand} video${made.length === 1 ? '' : 's'} for ${creator}**, script needed\n${made.map((m) => `• ${m.title} · posts ${fmt(m.post)}${m.brief ? `\n  Brief: ${m.brief}` : ''}\n  Card: ${m.url}`).join('\n')}`).catch(() => false);
    await log({ event: `More videos added: ${brand} × ${creator}`, outcome: 'Rule', email: { messageId: '' }, details: made.map((m) => `${m.title} ${m.url}`).join('\n').slice(0, 1900), creator }).catch(() => {});
  }
  return made;
}

// A card sent back to 2- Waiting For Brief after the writer was already pinged for it was put back on purpose (the link
// was another campaign's brief shared for an overview), so the sweep never moves it to Script Draft again. Renoise x Chris,
// Dec 7: the Black Friday overview link stayed in the Brief field, so every edit of the card (our own brief chase at
// 00:50 UTC) moved it to 4- Script Draft and pinged the script writer, the third time since Nov 26 (system check).
export function shouldSweepBrief({ brief, priorPings = 0 } = {}) {
  if (!/^https?:\/\//.test(String(brief || '').trim())) return false;
  return !(priorPings > 0);
}

// A brief link put on a card that is waiting for it (Harsh pasted Higgsfield × Chris #3's brief, Nov 11, and asked for it
// to go to the script writer): the card moves to Script Draft and the script writer is pinged, without anyone doing it by hand.
export async function briefsAddedToWaitingCards() {
  const out = [];
  for (const board of BOARDS) {
    try {
      const schema = await schemaOf(board.ds);
      const sp = findProp(schema, 'status');
      const bp = Object.entries(schema).find(([n, p]) => /^brief$/i.test(n) && ['url', 'rich_text'].includes(p.type));
      if (!sp || !bp) continue;
      const opts = sp[1].select?.options || sp[1].status?.options || [];
      const waiting = opts.find((o) => parseInt(o.name, 10) === 2);
      const draft = opts.find((o) => parseInt(o.name, 10) === SCRIPT_STATUS);
      if (!waiting || !draft) continue;
      const kind = sp[1].type === 'status' ? 'status' : 'select';
      const r = await notion('POST', `/data_sources/${board.ds}/query`, { page_size: 20, filter: { and: [{ property: sp[0], [kind]: { equals: waiting.name } }, { property: bp[0], [bp[1].type === 'url' ? 'url' : 'rich_text']: { is_not_empty: true } }, { timestamp: 'last_edited_time', last_edited_time: { on_or_after: new Date(Date.now() - 2 * 864e5).toISOString() } }] } });
      // only cards touched in the last two days: old cards left at Waiting with a link are not swept up
      for (const card of r.results || []) {
        const brief = plain(card.properties?.[bp[0]]).trim();
        if (!/^https?:\/\//.test(brief)) continue;
        const prior = await notion('POST', `/data_sources/4215bfda-0191-4e77-a40b-4c2d8b6e0d70/query`, { page_size: 1, filter: { and: [{ property: 'Details', rich_text: { contains: card.id.replace(/-/g, '') } }, { property: 'Event', title: { starts_with: 'Writer pinged' } }] } }).catch(() => null);
        if (!prior) continue; // can't tell whether the writer already had it: wait for the next run
        if (!shouldSweepBrief({ brief, priorPings: (prior.results || []).length })) continue;
        await notion('PATCH', `/pages/${card.id}`, { properties: { [sp[0]]: { [kind]: { name: draft.name } } } });
        await notion('PATCH', `/blocks/${card.id}/children`, { children: [{ object: 'block', type: 'callout', callout: { icon: { emoji: '📋' }, rich_text: [{ type: 'text', text: { content: `Brief from the brand: ${brief}` } }] } }] }).catch(() => {});
        const pd = Object.entries(card.properties || {}).find(([n, p]) => p.type === 'date' && /post/i.test(n))?.[1]?.date?.start;
        const title = titleOf(card);
        const ok = await discord(`${tag()} 📝 **Brief in: ${title}** (${board.creator}), please start the script.${pd ? `\nPosts ${pd}.` : ''}\nBrief: ${brief}\nNotion: ${card.url}`);
        // The marker pingNewSponsorCards looks for: without it the same new card was announced a second time as
        // "New video" nine minutes later (Dreamina x Chris (Artist Team), Nov 12)
        if (ok) await log({ event: `Writer pinged: ${title}`.slice(0, 120), outcome: 'Rule', email: { messageId: '' }, details: `Video: ${card.url} ${card.id.replace(/-/g, '')}`, creator: board.creator }).catch(() => {});
        out.push(`${title} (${board.creator})`);
      }
    } catch { /* that board next run */ }
  }
  return out;
}

// "Second brief: https://...", "Brief 3 - https://...", "Video 2 brief: https://..." -> [{ n: 2, link }]
const ORD = { first: 1, '1st': 1, one: 1, second: 2, '2nd': 2, two: 2, third: 3, '3rd': 3, three: 3, fourth: 4, '4th': 4, four: 4, fifth: 5, '5th': 5, five: 5 };
export function numberedBriefs(text) {
  const out = [];
  for (const line of String(text || '').split(/\n+/)) {
    const link = (line.match(/https?:\/\/\S+/) || [])[0];
    if (!link) continue;
    const before = line.slice(0, line.indexOf(link)).toLowerCase();
    let m = before.match(/\b(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th)\s+(video\s+)?brief\b/) || before.match(/\bbrief\s+(?:for\s+)?(?:the\s+)?(first|1st|second|2nd|third|3rd|fourth|4th|fifth|5th)\b/);
    let n = m ? ORD[m[1]] : 0;
    if (!n) { m = before.match(/\b(?:video|reel|brief)\s*#?\s*(\d)\b/); n = m ? Number(m[1]) : 0; }
    if (n >= 1 && n <= 9) out.push({ n, link: link.replace(/[)>.,]+$/, '') });
  }
  const seen = new Set();
  return out.filter((b) => !seen.has(b.n) && seen.add(b.n));
}

// Cards are "Brand × Creator" (video 1), "Brand × Creator (2)", "(3)"... Sets each card's Brief link, adds the brief
// to the page, and asks the script writer to redo a script that was written before this brief came in.
export async function putNumberedBriefs({ deal, board, numbered, email, x }) {
  const nb = String(deal.brand || '').toLowerCase().replace(/\b(ai|inc|llc|ltd|app|the|team|io|hq)\b/g, '').replace(/[^a-z0-9]+/g, '');
  if (nb.length < 3) return [];
  const cards = (await queryAll(board.ds)).filter((p) => !p.in_trash && !p.archived)
    .map((p) => ({ p, t: titleOf(p) || '', st: parseInt(plain(p.properties?.Status || p.properties?.status) || '0', 10) || 0 }))
    .filter(({ t, st }) => t.toLowerCase().replace(/[^a-z0-9]+/g, '').includes(nb) && st < 12 && !/archiv/i.test(t));
  const numOf = (t) => { const m = t.match(/\((\d)\)\s*$/); return m ? Number(m[1]) : 1; };
  const done = [];
  for (const b of numbered) {
    const card = cards.find((c) => numOf(c.t) === b.n);
    if (!card) continue;
    const props = card.p.properties || {};
    const briefKey = Object.keys(props).find((k) => /^brief$/i.test(k.trim()) && props[k].type === 'url');
    const sendKey = Object.keys(props).find((k) => /send to script writer/i.test(k));
    const old = briefKey ? props[briefKey].url : '';
    const same = old && old.split('?')[0] === b.link.split('?')[0];
    const p = {};
    if (briefKey && !same) p[briefKey] = { url: b.link };
    // a script already exists (4 Script Draft and later, before filming) and the brief changed: redo it
    const rewrite = !same && card.st >= 4 && card.st <= 5 && !!sendKey;
    if (rewrite) p[sendKey] = { [props[sendKey].type === 'status' ? 'status' : 'select']: { name: 'Brief changed' } };
    if (Object.keys(p).length) await notion('PATCH', `/pages/${card.p.id}`, { properties: p });
    if (!same) {
      await notion('PATCH', `/blocks/${card.p.id}/children`, { children: [
        { object: 'block', type: 'callout', callout: { icon: { emoji: '📋' }, rich_text: [{ type: 'text', text: { content: `Brief for video ${b.n} from ${deal.brand} (${todayIST()}): ` } }, { type: 'text', text: { content: b.link, link: { url: b.link } } }, { type: 'text', text: { content: rewrite ? '. The script below was written before this brief, so it goes back to the script writer.' : '' } }] } },
      ] }).catch(() => {});
    }
    done.push({ n: b.n, title: card.t, url: card.p.url, link: b.link, rewrite, same });
  }
  return done.filter((d) => !d.same);
}

// Every brief link goes to the script writer, labelled, never just the first one (AI Inspo x Duncan, Nov 11: the brief
// was a Google Doc plus a Drive folder of assets, and the script writer only got the folder)
export function briefLinkLines(links) {
  const list = [...new Set((links || []).filter(Boolean))];
  if (!list.length) return 'Brief: inside the Notion page';
  const label = (u) => /docs\.google\.com\/document/.test(u) ? 'Brief doc' : /docs\.google\.com\/presentation/.test(u) ? 'Brief slides' : /drive\.google\.com\/drive\/folders/.test(u) ? 'Drive folder' : /drive\.google\.com\/file/.test(u) ? 'Drive file' : /notion\.(so|site)/.test(u) ? 'Notion brief' : /feishu|larksuite/.test(u) ? 'Brief (Feishu)' : 'Brief link';
  // the brief document first, folders and other links after it
  const rank = (u) => /document|presentation|notion|feishu|larksuite/.test(u) ? 0 : /folders/.test(u) ? 2 : 1;
  const sorted = list.sort((a, b) => rank(a) - rank(b));
  return sorted.length === 1 ? `Brief: ${sorted[0]}` : `Brief (${sorted.length} links, read all of them):\n${sorted.map((u) => `• ${label(u)}: ${u}`).join('\n')}`;
}

// Safety net, every hour (Harsh, Nov 26: "there needs to be a fix, we can't just leave it like this"): whatever path made
// a card, a card on any creator board that has a brand brief but no POST DATE gets one: brief day (the day the card was
// made) + 6 days, or today + 6 if that day has already passed. It never touches Type or pings anyone but Harsh. Cards older
// than 30 days and cards already posted or archived are left alone. dry=true only reports.
export async function fillMissingPostDates({ dry = false } = {}) {
  const out = [];
  const since = new Date(Date.now() - 30 * 864e5).toISOString();
  for (const b of BOARDS) {
    try {
      const schema = await schemaOf(b.ds);
      const bp = Object.entries(schema).find(([n]) => ['brief', 'brand brief'].includes(lc(n)));
      const dp = Object.entries(schema).find(([n, v]) => v.type === 'date' && /post/i.test(n) && !/posted/i.test(n));
      if (!bp || !dp || !['url', 'rich_text'].includes(bp[1].type)) continue;
      const r = await notion('POST', `/data_sources/${b.ds}/query`, { page_size: 100, filter: { and: [
        { property: bp[0], [bp[1].type]: { is_not_empty: true } },
        { property: dp[0], date: { is_empty: true } },
        { timestamp: 'created_time', created_time: { on_or_after: since } },
      ] } }).catch(() => ({ results: [] }));
      const sp = findProp(schema, 'status');
      for (const p of r.results || []) {
        if (p.in_trash) continue;
        const n = parseInt(sp ? plain(p.properties?.[sp[0]]) : '', 10);
        if (Number.isFinite(n) && n >= 12) continue; // posted, repost, archive
        if (sp && /archive/i.test(plain(p.properties?.[sp[0]]) || '')) continue;
        const made = istStamp(Date.parse(p.created_time)).slice(0, 10);
        let day = sponsorPostDate(made);
        if (day < todayIST()) day = sponsorPostDate(todayIST());
        const props = {};
        setIf(schema, props, dp[0], day);
        // Only the date: tagging Type here would make the writer check announce the card again
        out.push(`${b.creator}: ${titleOf(p) || 'Untitled'} → POST DATE ${day}`);
        if (!dry) await notion('PATCH', `/pages/${p.id}`, { properties: props }).catch(() => out.pop());
      }
    } catch (e) { console.error('post date net', b.creator, e.message); }
  }
  if (!dry && out.length) await discord(`📅 **Cards with a brief but no POST DATE, now dated** (brief day + 6 days, change it if the brand gave a date)\n${out.map((l) => '• ' + l).join('\n')}`.slice(0, 1950), 'pm').catch(() => {});
  return out;
}
