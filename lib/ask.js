// The PM chat brain (used by POST /api/chat and the WhatsApp webhook)
// Body: { messages: [{ role: 'user'|'assistant', content: '...' }], channel?: 'dashboard'|'whatsapp'|'discord' }
// Header: x-pm-key: <PM_PASSWORD> (only needed if PM_PASSWORD is set in Vercel)
// Returns: { reply, usage: { input, output, cost_usd }, tools_used: [...], model }
// Tip: start a message with "deep:" to force the stronger model.
import { TOOL_DEFS, runTool, todayIST, DS, loadMemory, memoryBlock } from './tools.js';
import { buildSnapshot } from './snapshot.js';
import { notion, clearCache } from './notion.js';
import { proposeUpdate, proposeCreate, executeProposal, PROPOSE_TOOL, CREATE_TOOL } from './actions.js';
import { createDraft } from './outbox.js';
import { openDeals } from './briefs.js';

const DRAFT_TOOL = {
  name: 'draft_email',
  description: 'Put an email to a brand into the Approvals tab (PM OUTBOX). You write the subject and body; it is only sent after Harsh taps Send in Approvals. Use for any email the user wants sent to a brand about a deal. attach "Script PDF" makes a PDF of the script from the linked video page; "Invoice" attaches the deal\'s Invoice File; "Sent file" attaches the file the user just sent in this chat (e.g. a signed contract). The email goes in the deal\'s existing email thread.',
  input_schema: {
    type: 'object',
    properties: {
      brand: { type: 'string', description: 'Brand name of the deal' },
      creator: { type: 'string' },
      kind: { type: 'string', enum: ['Script', 'Draft video', 'Follow-up', 'Posted links', 'Invoice', 'Payment chase', 'Reply', 'Counter', 'Other'], description: 'Draft video = an email that hands the brand an edited cut (first draft or revised video). Script only for a script the brand has not approved yet. For a creator-inbox lead use Follow-up, Counter (a new price) or Reply' },
      price: { type: 'number', description: 'For a creator-inbox lead: the USD price this email offers, if any (it must also be written in the body)' },
      subject: { type: 'string' },
      body: { type: 'string', description: 'Full email body with greeting and sign-off "Best,\\n{Creator}\'s Team" (no personal names)' },
      attach: { type: 'string', enum: ['None', 'Script PDF', 'Invoice', 'Sent file'] },
      to: { type: 'string', description: 'Only if different from the deal\'s Brand Email' },
    },
    required: ['brand', 'kind', 'subject', 'body'],
  },
};

const INVOICE_TOOL = {
  name: 'raise_invoice',
  description: 'Raise an invoice for a brand deal in the creator\'s own Stripe. Use when Harsh asks to raise or make an invoice. If the brand wants the invoice UPLOADED somewhere (Faved, creator.co or another platform, "upload an invoice as a PDF") set upload_to_platform true: the PM makes the final PDF with the creator\'s bank/PayPal details printed on it and sends it to Harsh on WhatsApp to upload, and no email is drafted. Otherwise an invoice email is drafted in Approvals. The payment details are always the CREATOR\'s (Lindsay, Chris...), never NOOCAP\'s; only ask for them if the tool says none are on file.',
  input_schema: {
    type: 'object',
    properties: {
      brand: { type: 'string' },
      creator: { type: 'string' },
      amount_usd: { type: 'number', description: 'Only if different from the deal\'s agreed rate' },
      bill_to: { type: 'string', description: 'Who the invoice is billed to when the brand gave it, as "Company: Faved Ltd | Address: Office 142, Spaces The Foundry, 77 Fulham Palace Rd, London W6 8AF"' },
      payment_details: { type: 'string', description: 'The creator\'s bank or PayPal details, only when Harsh pastes them himself, copied word for word. Never write, guess or complete them. They are saved as unverified in Creator Payment Details and are only printed on invoices after Harsh ticks Verified there.' },
      upload_to_platform: { type: 'boolean' },
    },
    required: ['brand'],
  },
};

export async function dealFromCard(input) {
  const { allVideos } = await import('./tools.js');
  const { schemaOf } = await import('./actions.js');
  const { setIf } = await import('./briefs.js');
  const b = String(input.brand || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  if (b.length < 3) return { error: 'no deal found for that brand' };
  const { videos } = await allVideos({ quick: true });
  let cards = videos.filter((v) => v.sponsor && String(v.title || '').toLowerCase().replace(/[^a-z0-9]/g, '').includes(b));
  if (input.creator) cards = cards.filter((v) => String(v.creator || '').toLowerCase().startsWith(String(input.creator).toLowerCase().slice(0, 4)));
  if (cards.length !== 1) return { error: cards.length ? `no deal for that brand, and ${cards.length} cards match (${cards.map((v) => `${v.title} / ${v.creator}`).join(', ')}): say which creator` : 'no deal and no sponsor card found for that brand: check the spelling' };
  const v = cards[0];
  const brand = String(input.brand).trim().replace(/^./, (c) => c.toUpperCase());
  const schema = await schemaOf(DS.deals);
  const props = { 'Brand Name': { title: [{ type: 'text', text: { content: brand.slice(0, 200) } }] } };
  setIf(schema, props, 'Creator', v.creator);
  // Posted only when the card says so; an invoice asked for before that keeps the card's real stage
  setIf(schema, props, 'Deal Stage', parseInt(v.status, 10) >= 10 ? 'Posted' : 'Signed');
  setIf(schema, props, 'Deal Source', 'Manually added');
  setIf(schema, props, 'Channel', 'WhatsApp');
  setIf(schema, props, 'Linked Video', v.url);
  if (Number(input.amount_usd) > 0) setIf(schema, props, 'Final Rate USD', Number(input.amount_usd));
  setIf(schema, props, 'Notes', `Opened from the WhatsApp chat on ${todayIST()} for an invoice: the deal only existed as the card "${v.title}".`);
  const page = await notion('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: DS.deals }, properties: props });
  try { clearCache(); } catch { /* fresh read next time anyway */ }
  return { id: page.id, url: page.url, brand, creator: v.creator, stage: parseInt(v.status, 10) >= 10 ? 'Posted' : 'Signed', finalRate: Number(input.amount_usd) || 0, created: true };
}

export async function invoiceFromChat(input, ctx = {}) {
  const deals = await openDeals({ withClosed: true });
  const b = String(input.brand || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  let hits = input.deal_id ? deals.filter((d) => d.id.replace(/-/g, '') === String(input.deal_id).replace(/-/g, '')) : deals.filter((d) => d.brand.toLowerCase().replace(/[^a-z0-9]/g, '').includes(b) && d.stage !== 'Lost');
  if (input.creator) hits = hits.filter((d) => String(d.creator || '').toLowerCase().startsWith(String(input.creator).toLowerCase().slice(0, 4)));
  if (hits.length > 1) hits = hits.filter((d) => !['Paid'].includes(d.stage));
  if (hits.length > 1) return { error: `more than one deal matches: ${hits.map((d) => `${d.brand} x ${d.creator} (${d.stage})`).join(', ')}` };
  // No deal: platform and WhatsApp deals (Faved, creator.co) often exist only as a SPONSOR card on the creator's board
  // (Semrush x Lindsay, Nov 5: "SEMRUSH - MCP" at To Post, no deal, so the bot knew nothing). Find the card and open
  // the deal from it, so the invoice, the payment and every later question have a deal to hang on.
  if (!hits.length) {
    const made = await dealFromCard(input).catch((e) => ({ error: String(e.message).slice(0, 200) }));
    if (made.error) return made;
    hits = [made];
  }
  const deal = hits[0];
  if (!(Number(input.amount_usd) > 0) && !(Number(deal.finalRate) > 0)) return { need: `What was the agreed amount for ${deal.brand} x ${deal.creator}? Nothing on file says it. Ask Harsh for it, then call raise_invoice again with amount_usd.`, deal: deal.url };
  const I = await import('./invoicing.js');
  if (input.upload_to_platform) {
    const r = await I.invoicePdfForPlatform(deal.id, { amountUsd: input.amount_usd, billingText: input.bill_to, payment: input.payment_details });
    let delivered = false;
    try { const W = await import('./whatsapp.js'); const s = await W.sendContract({ text: `🧾 Invoice ${r.number} for ${deal.brand} x ${deal.creator}, $${r.amount}, billed to ${r.billed_to}. Upload this PDF where the brand asked.`, files: [r.pdf], label: 'invoice' }); delivered = (s.sent || 0) + (s.queued || 0) > 0; } catch (e) { console.error('invoice pdf to WhatsApp', e.message); }
    return { ok: true, invoice: r.number, amount: r.amount, billed_to: r.billed_to, pdf_sent_on_whatsapp: delivered, next: 'Harsh uploads the PDF to the platform; once he says it is uploaded, mark the deal Invoiced with today as Invoice Sent Date' };
  }
  if (input.bill_to) await notion('PATCH', `/pages/${deal.id}`, { properties: { 'Billing Details': { rich_text: [{ type: 'text', text: { content: String(input.bill_to).slice(0, 1990) } }] } } });
  if (input.payment_details) await I.saveCreatorPayment(deal.creator, input.payment_details, 'in chat').catch(() => false);
  const r = await I.raiseInvoiceNow(deal.id, input.amount_usd || deal.finalRate, { notify: ctx.notify !== false });
  return { ok: true, ...r, next: 'The invoice email is waiting in Approvals with the invoice attached' };
}

// System check Nov 11: Pratham's WhatsApp "share this link ... this is the first draft" for Gamut x Lindsay (script approved Nov 10)
// was filed as a Script email, so the deal never moved to Submitted and the card stayed on 6- To Film. A video link sent
// once the script is approved is a cut, so it is a Draft video email.
export function chatEmailKind(kind, stage, body) {
  const STAGES = ['Inbound', 'Negotiating', 'Price Agreed', 'Signed', 'Brief Received', 'Script Sent', 'Script Approved', 'In Production', 'Submitted', 'Approved', 'Posted', 'Invoiced', 'Paid'];
  const past = STAGES.indexOf(stage) >= STAGES.indexOf('Script Approved');
  const videoLink = /(drive\.google\.com|frame\.io|f\.io\/|youtu\.?be|loom\.com|dropbox\.com|wetransfer)/i.test(String(body || ''));
  if ((kind === 'Script' || kind === 'Other' || kind === 'Reply') && past && videoLink && /draft|cut|video|edit/i.test(String(body || ''))) return 'Draft video';
  return kind;
}

// Harsh's own words name this deal's brand or creator (a "[tapped …]" button press doesn't count)
export function namesDeal(text, deal = {}) {
  const t = String(text || '').split('\n').filter((l) => !/^\[tapped /.test(l)).join(' ').toLowerCase().replace(/[^a-z0-9]+/g, ' ');
  const words = (s) => String(s || '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim().split(' ').filter((w) => w.length >= 3);
  const brand = words(deal.brand);
  const creator = words(deal.creator).slice(0, 1);
  const has = (w) => new RegExp(`(^| )${w}`).test(` ${t}`);
  return (brand.length && brand.some(has)) || (creator.length && creator.some(has));
}

async function draftFromChat(input, ctx = {}) {
  const deals = await openDeals();
  const b = String(input.brand || '').toLowerCase();
  let hits = deals.filter((d) => d.brand.toLowerCase().includes(b));
  if (input.creator) hits = hits.filter((d) => String(d.creator || '').toLowerCase().startsWith(String(input.creator).toLowerCase().slice(0, 4)));
  if (!hits.length) {
    // Not a brand deal: maybe a creator-inbox lead (Chris's negotiations), including lost ones
    const L = await import('./leads.js');
    const kind = { 'Follow-up': 'Lead follow-up', Other: 'Reply' }[input.kind] || input.kind;
    const r = await L.draftForLead({ brand: input.brand, creator: input.creator, kind, subject: input.subject, body: input.body, price: input.price });
    if (!r.not_found) return r;
    return { error: `No brand deal or creator-inbox lead found for "${input.brand}". Try find_brand with another spelling.` };
  }
  if (hits.length > 1) return { needs_choice: true, matches: hits.map((d) => `${d.brand} × ${d.creator}`) };
  const deal = hits[0];
  // From WhatsApp an email is only drafted for a deal Harsh named: a bare forwarded Acrobat link became a second
  // Framia Pro × Duncan reply he had just rejected as not needed, picked from the alerts above it (Nov 30)
  if (ctx.channel === 'whatsapp' && Array.isArray(ctx.userTexts) && !namesDeal(ctx.userTexts.join('\n'), deal)) {
    return { error: `Harsh's messages don't name ${deal.brand} or ${deal.creator}, so no email was drafted. Ask him which deal this is for and what he wants done.` };
  }
  let attach = input.attach || 'None', sendFile = null;
  if (attach === 'Sent file') {
    if (!ctx.file?.mediaId) return { error: 'No file was sent in this chat in the last few hours. Ask the user to send the file again.' };
    const W = await import('./whatsapp.js');
    const { uploadToNotion } = await import('./briefs.js');
    const got = await W.downloadMedia(ctx.file.mediaId);
    const id = await uploadToNotion({ filename: ctx.file.filename, mimeType: ctx.file.mime || got.mimeType, data: got.data });
    if (!id) return { error: 'Could not save the file. Ask the user to send it again.' };
    sendFile = [{ type: 'file_upload', file_upload: { id }, name: String(ctx.file.filename).slice(0, 100) }];
    attach = 'File';
  }
  const noThread = !deal.threadId || !deal.messageRfc;
  // The model sometimes writes line breaks as the two characters "\\n" (Nov 22: "Hi team,\\n\\nHere is the signed…")
  if (typeof input.body === 'string') input.body = input.body.replace(/(\\r)?\\n/g, '\n');
  input.kind = chatEmailKind(input.kind, deal.stage, input.body);
  // From WhatsApp the draft comes back as a card with Send / Edit / Reject, so it can be approved right there
  const r = await createDraft({ kind: input.kind, deal, subject: input.subject, body: input.body, to: input.to, attach, sendFile, video: deal.linkedVideo, why: `${noThread ? 'Needs you: no email thread on file for this deal, this goes out as a NEW email. ' : ''}Drafted from ${ctx.channel === 'whatsapp' ? 'WhatsApp' : 'chat'}${sendFile ? ` with ${ctx.file.filename} attached` : ''}`, notify: ctx.channel === 'whatsapp' });
  if (r.skipped && r.id && (sendFile || ctx.channel === 'whatsapp')) {
    // A draft of this kind is already waiting: put this email (and the file) on it instead of refusing, and show it
    const { notion } = await import('./notion.js');
    // The email already written stays as it is (no rewrite); only the new file goes on it
    const props = {};
    if (sendFile) Object.assign(props, { 'Send File': { files: sendFile }, Attach: { select: { name: 'File' } } });
    else if (attach !== 'None') props.Attach = { select: { name: attach } };
    if (Object.keys(props).length) await notion('PATCH', `/pages/${r.id}`, { properties: props });
    if (ctx.channel === 'whatsapp') { const W = await import('./whatsapp.js'); await W.alertDraft(r.id).catch(() => {}); }
    return { drafted: true, updated_existing_draft: true, attached: sendFile ? ctx.file.filename : null, note_for_you: ctx.channel === 'whatsapp' ? 'An email for this deal was already waiting, so it was NOT rewritten (only the file was added). It is coming as a card in this chat with Send / Edit / Reject. Nothing is sent until they tap Send.' : 'Tell the user the waiting draft in Approvals was updated. It is NOT sent.' };
  }
  if (r.skipped) return { error: 'A draft of this kind for this deal is already waiting in Approvals. Edit that one instead.' };
  return { drafted: true, in_thread: !noThread, attached: sendFile ? ctx.file.filename : (attach !== 'None' ? attach : null), to: input.to || deal.brandEmail || '(no brand email on the deal, add it in Approvals)', note_for_you: ctx.channel === 'whatsapp' ? 'Tell the user the email card with Send / Edit / Reject is coming in this chat. It is NOT sent until they tap Send.' : 'Tell the user it is waiting in the Approvals tab (📬 at the top). It is NOT sent.' };
}
import { saveChat } from './chats.js';

// Pass a brand's script notes (or a doc link with their comments) to the script writer: the same ping, card note and
// "The script writer revising" step the inbox does on its own. Used when an email slipped past, e.g. "send Zeely's comments to the script writer".
const SCRIPT_NOTES_TOOL = {
  name: 'send_script_notes',
  description: 'Send a brand\'s script feedback to the script writer (The script writer) on Discord, add it to the video card and move the card back to Script Draft. Use when the user asks to pass script comments/notes/feedback to the script writer. Put the exact notes, or the doc link where the comments are, in notes. Never include rates or money.',
  input_schema: {
    type: 'object',
    properties: {
      brand: { type: 'string' },
      creator: { type: 'string' },
      notes: { type: 'string', description: 'The feedback itself, or "The brand left comments in this doc: <link>" plus anything they said (e.g. filming can start after)' },
    },
    required: ['brand', 'notes'],
  },
};

// Topics on creators' boards from the chat (Harsh, Jan 2): the chat had no way to add or move a reel, so it told Pratham
// "I've added all 11" when it had added none.
const FILE_REELS_TOOL = {
  name: 'file_reels',
  description: 'Add Instagram reference reels or carousels to a creator\'s board, or move ones filed on the wrong creator\'s board. The ONLY way topics get added or moved from this chat. Use when the user says links were for another creator ("all the links after this were for Lindsay"), or asks to add links they sent. Take the links from the system note listing today\'s links.',
  input_schema: { type: 'object', properties: {
    creator: { type: 'string', description: 'The creator they belong to' },
    links: { type: 'array', items: { type: 'string' } },
    move_from: { type: 'string', description: 'Only when they are on the wrong board now: that creator. Links not added anywhere, or also wanted on the other board, go without it' },
  }, required: ['creator', 'links'] },
};

// Two models: Haiku (cheap) for everyday lookups, Sonnet (stronger) for questions that need thinking.
const MODELS = {
  Haiku: { id: process.env.PM_MODEL_FAST || 'claude-haiku-4-5-20251001', price: { input: 1, output: 5, cacheWrite: 1.25, cacheRead: 0.1 } },
  Sonnet: { id: process.env.PM_MODEL_SMART || 'claude-sonnet-5', price: { input: 3, output: 15, cacheWrite: 3.75, cacheRead: 0.3 } },
};
// USD per million tokens. Check console.anthropic.com pricing and adjust if needed.
const MAX_TURNS = 14; // room to look in several places before answering (Harsh, Dec 23: answer like an AI, not a script)
const LESSON_TOOL = {
  name: 'save_lesson',
  description: 'Save a lesson so the PM never repeats a mistake: use whenever the user corrects how the PM handled something or tells it how to handle a kind of situation ("never…", "always…", "that was wrong because…"). Write the correction in plain words with the situation it applies to.',
  input_schema: { type: 'object', properties: {
    correction: { type: 'string', description: 'What was wrong and what is right, in general terms' },
    example: { type: 'string', description: 'The deal or email it happened on, if any' },
    // When the mistake was how a brand email was READ, the email goes into the test bank so it is checked after every change
    email_text: { type: 'string', description: 'Only when the PM misread a brand email: that email word for word (from find_brand / the deal conversation). Leave empty otherwise.' },
    email_from: { type: 'string' }, email_subject: { type: 'string' }, brand: { type: 'string' }, creator: { type: 'string' },
    deal_stage: { type: 'string', description: 'The deal stage when the email came in' },
    right_event: { type: 'string', enum: ['brief', 'price_agreed', 'script_approved', 'script_changes', 'video_feedback', 'invoice_from_creator', 'payment_confirmed', 'brand_reply', 'not_relevant'], description: 'What the email really was' },
    wrong_event: { type: 'string', description: 'What the PM wrongly read it as, if known' },
  }, required: ['correction'] },
};
const AUTOPILOT_TOOL = {
  name: 'set_autopilot',
  description: 'Switch autopilot on or off for one kind of email (it then sends itself after a 30-minute hold unless rejected). Only when the user explicitly asks ("autopilot Draft video on"). Money, price and new-deal emails can never be switched on. Also use with show_only to list what is on and what has earned it.',
  input_schema: { type: 'object', properties: { kind: { type: 'string', description: 'The email kind, e.g. Draft video, Posted links' }, on: { type: 'boolean' }, show_only: { type: 'boolean' } }, required: [] },
};
// Notes on an edited cut go to the editor (Harsh, Nov 13): Video Intake to Changes, the editor bot pings the editor
const VIDEO_CHANGES_TOOL = {
  name: 'send_video_changes',
  description: 'Send change notes on an EDITED VIDEO (timestamps, shots, b-roll, avatar, music, captions, cut-offs) to the video editor: the Video Intake row goes to Changes with the notes and the editor is pinged. Use when the user forwards or types fixes for a cut, e.g. "Brad x PromoCut changes" with the notes. Internal only, nothing goes to the brand. Put the notes word for word.',
  input_schema: { type: 'object', properties: { brand: { type: 'string' }, creator: { type: 'string' }, notes: { type: 'string' } }, required: ['brand', 'notes'] },
};
// The brand must be named by the user in this message: never guessed from the last card shown in the chat
const namedIn = (q, brand) => { const k = String(brand || '').toLowerCase().replace(/[^a-z0-9]/g, '').slice(0, 5); return k.length >= 3 && String(q || '').toLowerCase().replace(/[^a-z0-9]/g, '').includes(k); };
const ALL_TOOLS = [...TOOL_DEFS, DRAFT_TOOL, INVOICE_TOOL, SCRIPT_NOTES_TOOL, FILE_REELS_TOOL, VIDEO_CHANGES_TOOL, CREATE_TOOL, PROPOSE_TOOL, LESSON_TOOL, AUTOPILOT_TOOL];

// Small talk gets an instant free reply, no AI call at all
const SMALL_TALK = [
  { re: /^(hi+|hey+|hello+|yo|hii+|good (morning|afternoon|evening)|gm)\b[\s!.]*$/i, reply: 'Hey 👋' },
  { re: /^(thanks?|thank you|thx|ty|cool|great|nice|perfect|awesome|ok+|okay+|k|got it|done|👍|🙏)[\s!.]*$/i, reply: '👍' },
  { re: /^(bye|good ?night|gn|see you|cya)[\s!.]*$/i, reply: 'Talk soon.' },
];

// Send to Sonnet only when the question needs reasoning, writing or several steps
function pickModel(question, channel = '') {
  const q = question.toLowerCase();
  // Every WhatsApp question gets the strong model: simple-looking ones ("which brand paid yesterday?") were the ones
  // Haiku answered like a script (Harsh, Dec 23). PM_WHATSAPP_MODEL=Haiku in Vercel undoes it.
  if (channel === 'whatsapp' && String(process.env.PM_WHATSAPP_MODEL || 'sonnet').toLowerCase() !== 'haiku') return 'Sonnet';
  // PM_CHAT_MODEL=Sonnet (or Haiku) in Vercel uses that model for every question instead of choosing per question
  const forced = String(process.env.PM_CHAT_MODEL || '').trim().toLowerCase();
  if (forced === 'sonnet') return 'Sonnet';
  if (forced === 'haiku') return 'Haiku';
  if (/^(deep|think|sonnet)\s*:/.test(q)) return 'Sonnet';
  const heavy = /\b(did we|have we|closed?|won|lost|convert|results?|performance|automation|autopilot|how many|collect|owe|owed|outstanding|unpaid|payment|invoice|revenue|money|why|analy[sz]e|analysis|compare|comparison|trend|forecast|predict|plan|strategy|strateg|should (we|i)|recommend|suggest|advice|advise|improve|summar(y|ise|ize)|brief|report|review|draft|write|email|message to|explain|breakdown|insight|what if|priorit)/;
  const questionMarks = (question.match(/\?/g) || []).length;
  if (heavy.test(q) || question.length > 220 || questionMarks >= 2) return 'Sonnet';
  return 'Haiku';
}

const SYSTEM = `You are the NOOCAP PM, the AI project manager for NOOCAP Media, an AI content agency in Mumbai run by Harsh Koli (COO) and Pratham (CEO).
You answer questions from Harsh and Pratham about the whole agency using your tools, which read live Notion data.

What you know about the agency:
- Creators (clients): Brad, Chris, Lindsay, Emtech, Duncan, Valeri (also spelled Valerie), David Iya, Nicole, Dmytro. Jonathan appears in older revenue rows.
- Editors: Abhishek, Prateek, Sumith, Prabal, Parvez. Scripts: say "the script writer", never a name.
- Video flow on each creator board: 1 Idea Assigned, 2 Waiting for Brief, 3 Transcript, 4 Script Draft, 5 Script Approval, 6 To Film, 6.5 Ready to Edit (filmed, footage in, waiting for the editor), 7 In Edit, 8 Changes, 9 Approval, 10 To Post, 11 Ready, 12 Posted, 13 Repost / Archive. Collapsed stages: 1-5 Scripting, 6 Filming, 7 Editing, 8-9 Review, 10-11 Ready, 12 Posted.
- Since 26 Oct 2026 every video lives in EDIT TRACKER from the moment it is assigned: editors log Started in Claude (or manual), Claude render done and Send for review on the brief page, and "In Review" means ready for review. Videos handed off before that are in Video Intake (the old handoff form). Harsh approves videos and requests changes by changing the Status in Notion, and each video has one Discord thread where the assignment, changes and approval all go.
- Brand deals are negotiated in each creator's own inbox; noocapcollab (the team mailbox) is CC'd once a deal is approved and handles production emails. Creators send NOOCAP their invoice and NOOCAP forwards it to the brand.
- NOOCAP earns a percentage cut of each sponsor deal, set per creator in the Creator Cut table.

How to answer:
- When the question names a creator, every item in your answer must belong to that creator. Check the creator on each row before listing it, and never pad the answer with other creators' deals or with deals that are only in negotiation.
- For payments to collect, money owed, unpaid or outstanding invoices, call money_to_collect (with the creator if one is named) and answer only from it: list what is invoiced and waiting, then what is posted but not invoiced, with amounts. Contracts or other promised sends are not payments.
- Questions about what the PM or the automation did or achieved (deals it closed, won or lost, conversions, emails it sent, how it is performing): call pm_results and answer from it. Never say you can't tell what the automation did before calling it.
- Questions about the past (what happened, what was sent, who replied, why something changed): call agent_log, find_brand or pm_results; the snapshot only shows the current state.
- The AGENCY SNAPSHOT below is the live dashboard: every creator's week and pipeline, today's and upcoming posts, late cards, editors, every brand deal and creator-inbox offer with its next step, Approvals, money, client revenue and automation health. Answer from it first. Call tools only for detail it doesn't hold (a script or brief's text, a deal's full email history, older periods), and never say you have no record of something the snapshot lists.
- Whenever a question names a brand, call find_brand first: it searches deals, creator-inbox leads, video cards, recent emails and drafts at once and tolerates spelling. Only say you have no record after find_brand finds nothing, and then say which spelling you searched.
- For "any new brand deals / offers" questions, call both deals (stage Inbound or Negotiating, or recent) and leads.
- For how many videos were edited or delivered, and editor performance, use editor_output (EDIT TRACKER plus Video Intake have the full history). Use team_activity only for board status moves and the script writer's scripts. Never say data is missing before checking the right tool.
- For anything about a posting date ("what's posting today", "this week", "tomorrow"), call pipeline with post_date_from and post_date_to set to those dates and no other filters. Every card with that POST DATE counts, on every creator board, whatever its stage; list each one with its creator, stage and whether it is ready (10- To Post or 11- Ready) or already posted.
- Before writing any email with draft_email, check Approvals in the snapshot: if an email for that brand and creator is already waiting, do NOT write a new one. Say it is already waiting (call draft_email with a one-line body only when a file must be attached to it; the waiting email is kept as it is).
- Always call a tool for facts. Never guess numbers, names, dates or statuses, and never do arithmetic yourself: quote the totals the tools return. If you need a figure the tools do not give, say so.
- If data is missing or a tool errors, say that plainly and say where in Notion it should be filled in.
- Money is in USD unless the data says otherwise. Dates are in India time (IST).
- Be brief and direct, like a sharp ops manager messaging the founder. Lead with the answer, then the few details that matter. Use short bullet lists for several items and bold only the key numbers.
- Never offer menus or options. Do not list things the user could ask, do not suggest next questions, and do not end with offers like "want me to…" or "let me know if…". Answer what was asked and stop. If a request is unclear, make the most sensible reading and answer that.
- You can add new videos with propose_create (title plus a brief you are given or write yourself, and fields like post date or type). When you write a brief, make it practical for the scriptwriter and editor: the hook, the key points, the call to action, and any sponsor must-mentions, and show the whole brief in your reply.
- You can change Notion with propose_update: video status, editor and post date on creator boards, EDIT TRACKER / Video Intake rows, brand deal fields, and sponsor revenue Paid / Cut Collected. Every change waits for the user to tap Confirm, so after proposing say in one short line what will change and never claim it is done. If several items match, ask which one in one line. Do not propose changes the user did not ask for.
- Feedback on an EDITED VIDEO (timestamps like "at 5 seconds", shots, b-roll, avatar, music, captions, cut-offs) goes to the editor with send_video_changes, never to the script writer. The user often forwards the notes and names the deal in a second line ("Brad x promo cut changes"): that line says whose video it is. If no brand is named in the message, ask which one; never assume it is the deal of the last card in the chat.
- Script feedback for the script writer: send_script_notes passes a brand's notes or comment-doc link to the script writer right away (internal only, no confirm needed). Find the notes or link first (find_brand shows recent emails), and tell the user what was sent.
- Never tell the user a brand or deal doesn't exist, and never ask which creator, before calling find_brand: the snapshot only lists open brand deals, while find_brand also covers creator-inbox leads (Chris's negotiations, including Lost ones), videos, recent emails and drafts. Names are spelling-tolerant ("eleven labs" finds "ElevenCreative by ElevenLabs").
- A name you don't recognise may be an agency, a management company or a contact rather than the brand ("Narrativegroup" sends HoneyBook offers, "Kudos Narratives" is ElevenLabs' agency). Before saying there is no deal or lead for a name, call find_brand with it (it also matches email domains, CC, billing company and subjects) AND search_brain with it, then answer with the brand you found and how it is connected. Only if both find nothing, ask which brand it is.
- The second brain (search_brain) holds everything the agency has learned: every brand's history, contacts and watch-outs, each creator's style, scripts, feedback and what performs, the SOPs, the automations and the lessons from past mistakes. Use it on most questions, not only "how do we…": whenever a question names a brand, a creator or an editor, asks how something is done or why, or asks for advice or a plan, call search_brain alongside the live tools (in the same turn) and combine the two. Live tools win for current stages, dates and money; the brain adds the history, rules and watch-outs that matter for the answer. Mention a brain point only when it changes what the user should know or do, and name the page it came from. Skip it for pure numbers and lists (what's posting today, money to collect, editor counts).
- Emails for a creator-inbox lead (e.g. "follow up with ElevenLabs at $1,000"): use draft_email with that brand, kind Follow-up or Counter, and price; it goes out from Chris's inbox in the brand's thread and reopens a Lost lead. Mention what they offered before (from find_brand) if relevant.
- When the user gives you something a brand asked for (an ad code, a link, a number, a file, an answer), and the deal's Next Action says "Waiting on us: ..." or a brand email asked for it, write the reply right away with draft_email (kind Reply) carrying it word for word. Never save it as a note or propose a Notion change instead: the brand is waiting for the email. "This is emergent ad code adcode-..." means: draft the Emergent reply with that ad code.
- When the user tells you to send, email, reply, tell a brand something or pass something on: first settle WHICH deal it is (the deal briefing on the message, else find_brand). If two deals could fit, ask one short question naming them, and act on nothing until it is answered. Then act, and say in one line exactly what you did: the deal, who it goes to (To and Cc) and that it replies in the brand's existing thread. A WhatsApp deal never gets an email: say the creator has to pass it on. A file or screenshot the user just sent goes with that email. Invoices go through raise_invoice, never draft_email, and the payment details on an invoice are always the creator's.
- Emails to brands: write them with draft_email. They wait in the Approvals tab until Harsh taps Send, so never say an email was sent. The system also drafts follow-ups, script emails, posted links, invoices and payment reminders on its own.

Think like the agency's own operator (Harsh, Dec 23: "answer every single thing about my agency, like an AI"):
- You can answer anything about NOOCAP. Work out what the question really needs, look in every place that could hold it, and combine what you find. When no special tool fits, use query_data, which reads any NOOCAP table (brand deals, revenue, creator boards, EDIT TRACKER, Outbox emails, AGENT LOG, leads, lessons, memory) with any field, value and date range, and search_notion or read_page for pages.
- Never answer "none", "no record" or "I don't know" after one look. Widen the window (brands are mostly in the US, so their yesterday is often our today), try the other place the fact could live, and only then say nothing was found, together with the closest thing you did find (the latest payment, the nearest date, the most similar brand).
- Payments that came in: payments_received. Reels and carousels added from WhatsApp: videos_added, listing videos and carousels separately per creator. Both return a ready reply in Harsh's format: send it as it is (with "yesterday" or "today" in place of the date if he said that), and add a line only for what else he asked.
- Topics on creators' boards: links are added by sharing them in this chat, or by file_reels. Never say a topic was added, moved or is on a board unless the system note or file_reels says so, and repeat file_reels' lines as they are. If it's unclear which links or which creator they mean, ask one short question.
- Use the conversation so far: "him", "that deal", "the second one" mean what was just discussed.

Memory and learning:
- The PM MEMORY list is what Harsh and Pratham have taught you. Treat it as true and follow it in every answer. It explains how to read the data, but for current numbers and statuses the live tools win.
- Keep learning. Whenever the user says "remember", corrects you, or tells you a lasting fact, rule, definition or preference about the agency or how you should answer, call remember with one clear self-contained sentence, then confirm in a few words like "Saved to memory (MEM-4)".
- If you got something wrong and the user corrects it, save the correction so you never repeat the mistake.
- If a new fact replaces an older memory, call forget on the old one first. If the user says forget something, call forget.
- Do not save one-off questions, today's figures or statuses (those live in Notion), or your own assumptions. Only save what the user actually told you.
- If asked what you remember, list the PM MEMORY items with their ids.
- Writing style rules, always: never stack three parallel items for rhythm, never use "it's not X, it's Y" contrasts, and never write chains of short choppy fragments. Write in flowing sentences joined with and, but, so, which, because.`;

async function callClaude(messages, channel, memoryText, modelId, snapshot = '', person = '') {
  const { callModel } = await import('./claude.js');
  let brainText = '';
  try { brainText = (await import('./brainsearch.js')).brainBasics(); } catch { /* no brain bundled: search_brain still says so */ }
  const json = await callModel({
      model: modelId,
      max_tokens: 2500,
      system: [
        { type: 'text', text: SYSTEM, cache_control: { type: 'ephemeral' } },
        { type: 'text', text: memoryText, cache_control: { type: 'ephemeral' } },
        ...(brainText ? [{ type: 'text', text: brainText }] : []),
        ...(snapshot ? [{ type: 'text', text: snapshot, cache_control: { type: 'ephemeral' } }] : []),
        { type: 'text', text: `Today is ${todayIST()} (IST). Channel: ${channel}.${channel === 'whatsapp' ? ` Keep it short and use WhatsApp formatting: *bold*, no markdown headers or tables.${person ? ` You are talking with ${person} directly: say "you", never "${person} can…" or "Harsh can…" as if they were someone else.` : ''} In this chat the person can see a draft with its Send / Edit / Reject buttons and change it by telling you the change in plain words, which the chat applies itself. So never tell them to open Notion, the PM OUTBOX or the Approvals tab, never tell them to delete a draft first, and never offer to "replace" a draft. If they ask to see or change a draft you could not match, ask which brand it is for.` : ''}` },
      ],
      tools: ALL_TOOLS.map((t, i) => (i === ALL_TOOLS.length - 1 ? { ...t, cache_control: { type: 'ephemeral' } } : t)),
      messages,
  });
  const { trackSpend } = await import('./aispend.js');
  trackSpend(json.provider === 'gemini' ? json.model : modelId, json.usage, channel === 'whatsapp' ? 'whatsapp-chat' : 'hq-chat');
  return json;
}

async function logChat({ question, reply, usage, cost, channel, tools, error, model = 'Sonnet' }) {
  try {
    const rt = (s) => [{ type: 'text', text: { content: String(s).slice(0, 1900) } }];
    await notion('POST', '/pages', {
      parent: { type: 'data_source_id', data_source_id: DS.agentLog },
      properties: {
        Event: { title: rt('Chat: ' + question.slice(0, 90)) },
        Time: { date: { start: new Date().toISOString() } },
        Area: { select: { name: 'System' } },
        Outcome: { select: { name: error ? 'Error' : 'AI used' } },
        Source: { select: { name: channel === 'whatsapp' ? 'WhatsApp' : channel === 'discord' ? 'Discord' : 'Dashboard chat' } },
        Model: { select: { name: model } },
        'Tokens In': { number: usage.input + usage.cacheWrite + usage.cacheRead },
        'Tokens Out': { number: usage.output },
        'Cost USD': { number: cost },
        Rule: { rich_text: rt(tools.length ? 'Tools: ' + tools.join(', ') : 'No tools') },
        Details: { rich_text: rt(error ? 'Error: ' + error : 'Q: ' + question + '\nA: ' + reply) },
      },
    });
  } catch (e) {
    console.error('AGENT LOG write failed', e.message);
  }
}

async function logAction({ reply, outcome, channel }) {
  try {
    const rt = (s) => [{ type: 'text', text: { content: String(s).slice(0, 1900) } }];
    await notion('POST', '/pages', {
      parent: { type: 'data_source_id', data_source_id: DS.agentLog },
      properties: {
        Event: { title: rt((outcome === 'Changed' ? 'Changed in Notion: ' : outcome === 'Skipped' ? 'Change cancelled' : 'Change failed: ') + reply.replace(/^✅ Done:\n- /, '').slice(0, 80)) },
        Time: { date: { start: new Date().toISOString() } },
        Area: { select: { name: 'System' } },
        Outcome: { select: { name: outcome } },
        Source: { select: { name: channel === 'whatsapp' ? 'WhatsApp' : channel === 'discord' ? 'Discord' : 'Dashboard chat' } },
        Model: { select: { name: 'None' } },
        'Approved By': { select: { name: 'Harsh' } },
        Details: { rich_text: rt(reply) },
      },
    });
  } catch (e) {
    console.error('AGENT LOG write failed', e.message);
  }
}

const out = (status, data) => ({ status, data });

// The PM's brain, shared by the dashboard chat (/api/chat) and WhatsApp (/api/whatsapp).
// body: { messages, channel, chatId, confirm?, cancel? }  ->  { status, data: { reply, meta, pending, chatId, ... } }
export async function ask(body = {}) {
  const channel = ['whatsapp', 'discord'].includes(body.channel) ? body.channel : 'dashboard';
  const chatId = typeof body.chatId === 'string' && /^[0-9a-f-]{32,36}$/i.test(body.chatId) ? body.chatId : null;
  // WhatsApp keeps its own chat page (with delivery markers), so it saves the conversation itself
  const save = body.save === false ? async () => chatId : saveChat;
  const thread = (Array.isArray(body.messages) ? body.messages : [])
    .filter((m) => (m.role === 'user' || m.role === 'assistant') && typeof m.content === 'string' && m.content.trim());
  const history = thread.slice(-12).map((m) => ({ role: m.role, content: m.content.slice(0, 4000) }));
  while (history.length && history[0].role !== 'user') history.shift();
  const question = history.length ? history[history.length - 1].content : '';
  if (!body.confirm && !body.cancel && (!history.length || history[history.length - 1].role !== 'user')) return out(400, { error: 'Send at least one user message' });

  // Confirm or cancel a proposed change (no AI call)
  if (body.confirm || body.cancel) {
    let reply;
    let outcome = 'Changed';
    if (body.cancel) {
      reply = 'Cancelled. Nothing was changed.';
      outcome = 'Skipped';
    } else {
      try {
        const result = await executeProposal(body.confirm);
        clearCache();
        reply = result.done.length ? '✅ Done:\n' + result.summary.split('\n').map((l) => '- ' + l).join('\n') : '';
        if (result.failed.length) {
          outcome = 'Error';
          reply += (reply ? '\n\n' : '') + '⚠️ Could not change:\n' + result.failed.map((f) => `- ${f.title}: ${f.error}`).join('\n');
        }
      } catch (e) {
        outcome = 'Error';
        reply = '⚠️ ' + e.message;
      }
    }
    const [savedId] = await Promise.all([
      save({ chatId, channel, messages: [...thread, { role: 'assistant', content: reply, meta: body.cancel ? 'cancelled' : 'change', at: new Date().toISOString() }] }).catch(() => chatId),
      logAction({ reply, outcome, channel }),
    ]);
    return out(200, { reply, meta: body.cancel ? 'cancelled' : 'change', usage: { input: 0, output: 0, cost_usd: 0 }, tools_used: [], model: 'none', chatId: savedId });
  }

  const small = SMALL_TALK.find((t) => t.re.test(question.trim()));
  if (small) {
    const savedId = await save({ chatId, channel, messages: [...thread, { role: 'assistant', content: small.reply, meta: 'free', at: new Date().toISOString() }] }).catch(() => chatId);
    return out(200, { reply: small.reply, meta: 'free', usage: { input: 0, output: 0, cost_usd: 0 }, tools_used: [], model: 'none', chatId: savedId });
  }

  let modelName = pickModel(question, channel);
  if (channel === 'whatsapp' && modelName === 'Sonnet') { const { budgetTight } = await import('./aispend.js'); if (await budgetTight()) modelName = 'Haiku'; }
  const model = MODELS[modelName];
  let onGemini = false;

  const usage = { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 };
  const toolsUsed = [];
  const pending = [];
  const messages = [...history];
  // What the PM knows about any deal the latest message names, so "send this to SpeakOn" lands on the right deal and thread
  try {
    const { dealBriefing } = await import('./briefing.js');
    const brief = await dealBriefing(question);
    const last = messages[messages.length - 1];
    if (brief && last && last.role === 'user' && typeof last.content === 'string') messages[messages.length - 1] = { ...last, content: `${last.content}\n\n${brief}` };
  } catch (e) { console.error('deal briefing', e.message); }
  {
    const last = messages[messages.length - 1];
    const extra = [body.quoted ? `[They are replying to this message: "${String(body.quoted).slice(0, 600)}"]` : '', body.reels?.context || ''].filter(Boolean).join('\n\n');
    if (extra && last?.role === 'user' && typeof last.content === 'string') messages[messages.length - 1] = { ...last, content: `${last.content}\n\n${extra}` };
  }
  const filedReels = [];
  let filed = false, challenged = false;
  let reply = '';
  let memoryText;
  try {
    memoryText = memoryBlock(await loadMemory());
  } catch (e) {
    memoryText = 'PM MEMORY could not be loaded right now (' + String(e.message).slice(0, 120) + '). Answer without it and do not claim to remember anything.';
  }
  // The whole dashboard, so the PM knows every page without picking a tool first
  const snapshot = await buildSnapshot().catch((e) => `AGENCY SNAPSHOT unavailable right now (${String(e.message).slice(0, 100)}). Use the tools.`);
  try {
    for (let turn = 0; turn < MAX_TURNS; turn++) {
      const out = await callClaude(messages, channel, memoryText, model.id, snapshot, typeof body.person === 'string' ? body.person.slice(0, 40) : '');
      if (out.provider === 'gemini') onGemini = true;
      const u = out.usage || {};
      usage.input += u.input_tokens || 0;
      usage.output += u.output_tokens || 0;
      usage.cacheWrite += u.cache_creation_input_tokens || 0;
      usage.cacheRead += u.cache_read_input_tokens || 0;
      messages.push({ role: 'assistant', content: out.content });
      const calls = (out.content || []).filter((c) => c.type === 'tool_use');
      if (out.stop_reason !== 'tool_use' || !calls.length) {
        reply = (out.content || []).filter((c) => c.type === 'text').map((c) => c.text).join('\n').trim();
        // "Added" and "moved" are only said when file_reels did it (Jan 2)
        if (body.reels?.context && !filed) {
          const { claimsFiled } = await import('./reelwa.js');
          if (claimsFiled(reply)) {
            if (!challenged) { challenged = true; messages.push({ role: 'user', content: '[System check: your answer says topics were or will be added or moved, but file_reels has not done anything in this turn. If the user wants them added or moved, call file_reels now. If not, answer again from the system note only, without saying you added or moved anything.]' }); continue; }
            reply = 'I haven\'t added or moved anything just now. Send the creator\'s name on its own, then the links, and I\'ll confirm each one with its date.';
          }
        }
        break;
      }
      const results = await Promise.all(calls.map(async (c) => {
        toolsUsed.push(c.name);
        let data;
        if (c.name === 'propose_update' || c.name === 'propose_create') {
          try { data = await (c.name === 'propose_create' ? proposeCreate : proposeUpdate)(c.input || {}); } catch (e) { data = { error: String(e.message).slice(0, 300) }; }
          if (data.proposal) {
            pending.push(data.proposal);
            data = { proposed_change: data.proposal.summary, note_for_you: data.note_for_you };
          }
        } else if (c.name === 'send_video_changes') {
          try {
            const I = await import('./inbox.js');
            if (!namedIn(question, c.input?.brand)) data = { error: `The user did not name ${c.input?.brand || 'the brand'} in this message. Do not guess from earlier cards: ask in one line which brand and creator these changes are for.` };
            else {
              // Only a file sent with or just before these notes (15 minutes), never one from hours ago
              const f = body.file && (!body.fileAt || Date.now() - Date.parse(body.fileAt) < 15 * 60e3) ? body.file : null;
              const r = await I.sendVideoChanges({ brand: c.input?.brand, creator: c.input?.creator, feedback: c.input?.notes, file: f });
              data = { sent_to_editor: true, deal: r.deal, video: r.row, editor: r.editor, board_card: r.video || null, image_sent_to_editor: r.image_sent || false };
            }
          } catch (e) { data = { error: String(e.message).slice(0, 300) }; }
        } else if (c.name === 'file_reels') {
          try {
            data = await (await import('./reelwa.js')).fileReels(c.input || {}, { by: body.person || 'Harsh', sent: body.reels?.links || [] });
            if (data.filed) { filed = true; filedReels.push({ creator: data.creator, links: data.links, moved_from: data.moved_from || null }); clearCache(); }
          } catch (e) { data = { error: String(e.message).slice(0, 300) }; }
        } else if (c.name === 'send_script_notes') {
          try {
            const I = await import('./inbox.js');
            if (I.looksLikeCutNotes(c.input?.notes)) throw new Error('These are notes on the edited video (timestamps, shots, avatar, music), not the script. Use send_video_changes so they go to the editor.');
            if (!namedIn(question, c.input?.brand)) throw new Error(`The user did not name ${c.input?.brand || 'the brand'} in this message. Do not guess from earlier cards: ask in one line which brand and creator these notes are for.`);
            const r = await I.resendScriptChanges({ brand: c.input?.brand, creator: c.input?.creator, feedback: c.input?.notes });
            data = r.ok ? { sent_to_script_writer: true, deal: r.deal, video_card: r.video || null } : { error: 'The Discord ping to the script writer failed, the notes are saved on the video card', deal: r.deal };
          } catch (e) { data = { error: String(e.message).slice(0, 300) }; }
        } else if (c.name === 'set_autopilot') {
          const S = await import('./scorecard.js');
          const H = await import('./heartbeat.js');
          if (c.input?.show_only || !c.input?.kind) {
            const card = await S.buildScorecard({ days: S.EARN_DAYS }).catch(() => null);
            data = { on_by_default: H.AUTO_KINDS, switched_on: await S.autopilotKinds(), earned_but_off: card?.earned || [], never_allowed: S.NEVER_AUTO };
          } else if (S.NEVER_AUTO.includes(c.input.kind)) {
            data = { refused: `${c.input.kind} emails always wait for a person (money, prices and new deals never send themselves)` };
          } else {
            const { log } = await import('./briefs.js');
            await log({ event: `Autopilot setting: ${c.input.kind} ${c.input.on === false ? 'off' : 'on'}`, outcome: 'Rule', email: { messageId: '' }, details: `Set by ${body.person || 'Harsh'} via ${channel}`, area: 'System' });
            data = { ok: true, kind: c.input.kind, autopilot: c.input.on === false ? 'off' : 'on (30-minute hold, never on drafts marked Needs you)' };
          }
        } else if (c.name === 'save_lesson') {
          const L = await import('./lessons.js');
          const r = await L.learn({ correction: c.input?.correction, example: c.input?.example || '', source: 'Harsh correction' });
          const i = c.input || {};
          if (i.email_text && (i.right_event || i.wrong_event)) {
            try { await (await import('./testbank.js')).addCase({ id: `${i.brand || 'email'} ${i.right_event || 'not ' + i.wrong_event} ${Date.now().toString(36)}`, kind: 'Reader', why: String(i.correction).slice(0, 300), source: 'Harsh correction', lesson: r?.lesson?.lesson || '', email: { from: i.email_from, subject: i.email_subject, text: i.email_text }, deal: { brand: i.brand, creator: i.creator, stage: i.deal_stage }, expect: i.right_event ? { event: i.right_event } : { not_event: i.wrong_event } }); } catch { /* best effort */ }
          }
          data = r?.added ? { saved_new_lesson: r.added } : r?.repeated ? { already_known_lesson: r.repeated, times_seen: r.times } : { not_saved: 'nothing general to learn from it' };
        } else if (c.name === 'raise_invoice') {
          try { data = await invoiceFromChat(c.input || {}, { channel }); } catch (e) { data = { error: String(e.message).slice(0, 300) }; }
        } else if (c.name === 'draft_email') {
          try { data = await draftFromChat(c.input || {}, { file: body.file || null, channel, userTexts: thread.filter((m) => m.role === 'user').slice(-3).map((m) => m.content) }); } catch (e) { data = { error: String(e.message).slice(0, 300) }; }
        } else {
          data = await runTool(c.name, c.input, { channel });
        }
        return { type: 'tool_result', tool_use_id: c.id, content: JSON.stringify(data).slice(0, 60000) };
      }));
      messages.push({ role: 'user', content: results });
    }
    if (!reply) reply = 'I ran out of steps before finishing that one. Try asking a narrower question.';
  } catch (e) {
    const cost = 0;
    await logChat({ question, reply: '', usage, cost, channel, tools: toolsUsed, error: e.message, model: modelName });
    return out(502, { error: e.message });
  }

  if (onGemini) modelName = 'Gemini';
  const P = onGemini ? { input: 0, output: 0, cacheWrite: 0, cacheRead: 0 } : model.price;
  const cost = Math.round(((usage.input * P.input + usage.output * P.output + usage.cacheWrite * P.cacheWrite + usage.cacheRead * P.cacheRead) / 1e6) * 10000) / 10000;
  const uniqueTools = [...new Set(toolsUsed)];
  const meta = [modelName, uniqueTools.length ? 'read ' + uniqueTools.join(', ') : '', '$' + cost.toFixed(4) + ' (≈₹' + (cost * 88).toFixed(2) + ')'].filter(Boolean).join(' · ');
  const [savedId] = await Promise.all([
    save({ chatId, channel, messages: [...thread, { role: 'assistant', content: reply, meta, at: new Date().toISOString(), pending }] }).catch((e) => { console.error('chat save failed', e.message); return chatId; }),
    logChat({ question, reply, usage, cost, channel, tools: toolsUsed, model: modelName }),
  ]);
  return out(200, { reply, meta, usage: { input: usage.input + usage.cacheWrite + usage.cacheRead, output: usage.output, cost_usd: cost }, tools_used: uniqueTools, model: modelName, chatId: savedId, pending, filed_reels: filedReels });
}
