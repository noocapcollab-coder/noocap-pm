// Brand emails nobody answered (Harsh, Nov 17: "we haven't replied most of them"). Reads every deal's own record of its
// emails (the 📨 lines on the deal page, from every inbox) and lists the deals whose newest email is from the brand, with
// no reply waiting in Approvals. Pure parts are exported for tests.
import { notion, plain } from './notion.js';
import { openDeals } from './briefs.js';
import { readTranscript } from './memory.js';
import { OUTBOX_DS, WARM_SENTENCE } from './outbox.js';

// Where the brand's own words end and the quoted thread starts, in the languages brands' mail apps write it
// (VivaVideo x Duncan, Dec 17: Jessie's Chinese Gmail wrote "noocap collab <...> 于2026年12月16日周三 19:05写道：", which no
// split caught, so the quoted script counted as her email and the 'feedback later' check never matched)
const QUOTE_START = /\n\s*(?:On .{0,200}wrote:|El .{0,120}escribi[oó]:|Am .{0,120}schrieb .{0,80}:|Le .{0,120}a [ée]crit\s*:|.{0,200}写道[:：]|发件人|.{0,80}작성:|-{2,}\s*Original Message|-{10,}|From:|>)/i;
export function ownWords(text) { return String(text || '').split(QUOTE_START)[0]; }
// The newest email in a deal's record: { side: 'brand'|'ours', date, from, subject, text }
export function lastEntry(transcript) {
  const parts = String(transcript || '').split(/\n?(?=📨 )/).filter((p) => p.startsWith('📨 '));
  const p = parts[parts.length - 1];
  if (!p) return null;
  const head = p.split('\n')[0];
  const m = head.match(/^📨 (\d{4}-\d{2}-\d{2}) · (.+?) · (.*)$/) || head.match(/^📨 (\d{4}-\d{2}-\d{2}) · (.+)$/);
  if (!m) return null;
  const who = m[2] || '';
  const side = /^brand\b/i.test(who) ? 'brand' : 'ours';
  return { side, date: m[1], from: who.replace(/^brand\s*/i, '').replace(/^\(|\)$/g, ''), subject: m[3] || '', text: p.split('\n').slice(1).join('\n').replace(/<br\s*\/?>/g, '\n').trim() };
}

export async function unanswered({ days = 10 } = {}) {
  // A paused deal (a duplicate opened on the same thread, or one Harsh paused) never answers anything: its live sibling
  // does (Topview AI x Lindsay, Nov 26 night check: duplicate BD-95, paused, still at Submitted, sent draft_review_ack
  // 'we'll wait for the feedback' to Su Wern three hours after she approved the video on BD-94, and she asked whether
  // more changes were needed)
  const deals = (await openDeals({ withClosed: true })).filter((d) => d.stage !== 'Lost' && d.channel !== 'WhatsApp' && !d.paused);
  const since = new Date(Date.now() - days * 864e5).toISOString().slice(0, 10);
  const waiting = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 100, filter: { property: 'Status', select: { equals: 'Draft' } } }).catch(() => ({ results: [] }));
  const hasDraft = new Set((waiting.results || []).flatMap((r) => (r.properties?.Deal?.relation || []).map((x) => x.id.replace(/-/g, ''))));
  const out = [];
  for (const d of deals) {
    if (d.lastBrand && String(d.lastBrand).slice(0, 10) < since) continue;
    const t = await readTranscript(d.id, 6000).catch(() => '');
    const e = lastEntry(t);
    if (!e || e.date < since) continue;
    // The creator's team looped us in (or forwarded the brief) and NOOCAP never wrote in the deal: the brand is still
    // waiting to hear we have it (HubSpot x Duncan, Nov 20, found only when Harsh looked on Nov 23)
    const loopIn = e.side === 'ours' && /team/i.test(e.from) && !/📨 \d{4}-\d{2}-\d{2} · us\b/.test(t);
    if (e.side !== 'brand' && !loopIn) continue;
    if (e.side === 'brand' && answeredSameDay(e.date, d.lastBrand, d.lastOur)) continue;
    out.push({ kind: loopIn ? 'loop-in, NOOCAP never replied' : 'brand wrote last', id: d.id, url: d.url, deal: `${d.brand} × ${d.creator || '?'}`, stage: d.stage, threadId: d.threadId, date: e.date, from: e.from, subject: e.subject, text: e.text.slice(0, 900), draftWaiting: hasDraft.has(d.id.replace(/-/g, '')), card: d.linkedVideo || '', nextAction: d.nextAction, lastBrand: d.lastBrand || '' });
  }
  return out.sort((a, b) => (a.date < b.date ? 1 : -1));
}

// The deal page lists emails by day only, so two emails on the same day can sit in the wrong order. When our newest email
// (Last Our Reply) is later than the brand's newest (Last Brand Reply) on that same day, we already answered (Emergent x
// Chris, Dec 1: Karan's "any update?" at 07:37 UTC was answered at 07:38 with the signed contract link, yet it was listed
// last on the page and the reply check drafted "the signed contract was sent" again at 09:32; afternoon system check). Pure.
export function answeredSameDay(day, lastBrand, lastOur) {
  const b = Date.parse(lastBrand || ''), o = Date.parse(lastOur || '');
  if (!Number.isFinite(b) || !Number.isFinite(o) || o <= b) return false;
  const istDay = (t) => new Date(t + 5.5 * 36e5).toISOString().slice(0, 10);
  return istDay(o) === istDay(b) || istDay(o) === String(day || '');
}

// No reply is needed for: an emoji reaction, a signing platform's "all parties signed" notice, an out-of-office. Pure.
export function noReplyNeeded(text) {
  const t = String(text || '');
  // A bare emoji ("👍", with or without the signature under it) needs no answer (Luma AI x Lindsay, Nov 26 night check)
  const head = t.split(/\n\s*(?:best|thanks|thank you|regards|kind regards|cheers)\b/i)[0];
  if (head.trim() && /^[\p{Extended_Pictographic}\p{P}\s\u200d\ufe0f]+$/u.test(head)) return true;
  return /reacted via Gmail|已通过 Gmail|reacted to your message/i.test(t)
    || /^\s*(completed:|all parties have signed|you('ve| have) (signed|completed))/im.test(t)
    || /\b(out of (the )?office|automatic reply|auto-?reply)\b/i.test(t.slice(0, 300))
    || pleasantryOnly(t)
    || platformNudge(t)
    || feedbackComingLater(t)
    || newBriefComingLater(t)
    || updateComingOnly(t)
    || scheduleNoticeOnly(t)
    || receiptOrRouteOnly(t)
    || paymentPromiseOnly(t);
}
// The brand only says the payment is coming ("Really sorry for the delay! The payment will be completed within this
// week. Apologies again"), with no question, no request, no proof and no paid claim: nothing is owed by email, the
// chase rhythm covers it. Tripo 3D x Lindsay, Dec 16: the hourly reply check drafted "No worries at all ... we'll keep an
// eye out for the payment" as a Needs-you reply (rule 98; system check Dec 16 night). Pure.
export function paymentPromiseOnly(text) {
  let own = ownWords(text);
  const sign = own.search(SIGN_OFF_LINE);
  if (sign > 0 && own.slice(0, sign).trim()) own = own.slice(0, sign);
  if (!own.trim() || own.length > 900 || /\?|https?:\/\//.test(own) || hasNotes(own)) return false;
  // "I'll continue to follow up and share the transfer confirmation" is their own promise, not a request to us
  // (Dreamina x Chris, Dec 29 night check), so their own "I'll / we'll ..." clauses are left out of the request test
  const asks = own.replace(/\b(?:i|we)(?:['’]ll| will| shall)\b[^.!?\n]*/gi, ' ');
  if (/\b(?:please|could you|can you|kindly|let (?:me|us) know|send (?:us|me|over)|share)\b/i.test(asks)) return false;
  // a paid claim, proof or a new invoice detail is handled elsewhere and still reaches Harsh
  if (/\b(?:paid|have sent|has been (?:sent|made|completed|processed|released)|was (?:sent|made|completed|processed)|receipt|proof|screenshot|attached|remittance|invoice (?:number|details?)|w-?9|bank details|wrong amount)\b/i.test(own)) return false;
  return /\bpayments?\b[^.!?\n]{0,40}\b(?:will|should|is going to|are going to|gets?)\s+(?:be\s+)?(?:completed|processed|made|released|sent|done|issued|cleared|go(?:ing)? out)\b/i.test(own)
    || /\b(?:we|i)(?:['’]ll| will| shall)\s+(?:complete|process|release|send|make|clear)\s+(?:the\s+|your\s+)?payment\b/i.test(own)
    // "We expect the $1,500 payment to reach your account very soon" (Dreamina x Chris, Dec 29 night check: Kepan's
    // apology became a WhatsApp "is asking for: send another payment follow-up"; rule 98, lesson seen 7 times)
    || /\b(?:expect|anticipate)\w*\s+(?:the\s+|your\s+)?(?:\$?[\d,.]+\s+)?payments?\b[^.!?\n]{0,40}\b(?:reach|arrive|land|clear|go through|be (?:sent|completed|processed|released))/i.test(own)
    // "I've followed up with our Accounting team to confirm the payment status and will keep you updated as soon as I
    // hear back" (Polar x Valeri, Jan 2: the fixed invoice_received_ack was drafted and only the send check held it;
    // updateComingOnly stops at the word "payment", so a status check with finance promised news and asked nothing;
    // night check, rule 98, lesson seen 8 times)
    || (/\b(?:follow(?:ed|ing)? up|check(?:ed|ing)?|confirm(?:ed|ing)?|ask(?:ed|ing)?|reach(?:ed|ing)? out)\b[^.!?\n]{0,40}\b(?:accounting|finance|payments?|billing|ap)\s*(?:team|department|dept)?\b/i.test(own)
      && /\b(?:(?:i|we)(?:['’]ll| will| shall)|and (?:will|shall))\s+(?:keep you (?:posted|updated)|let you know|update you|get back to you|come back to you|be in touch|revert)\b/i.test(own));
}
// The brand only confirms it received what we sent ("Thank you so much for revising the script so quickly! We've received
// the updated version and will get back to you within one day") or only says where things go ("Please share the amended
// video through the platform, not through this thread"): no notes, no question, so nothing is owed. The words "revising"
// and "amended" used to fire script_changes_ack / video_changes_ack from the hourly reply check, word for word the same as
// our earlier email (Renoise x Chris and Panda Security x Chris, Dec 15; night system check, rules 79, 98 and 101). Pure.
const RECEIPT = /\b(?:(?:we(?:'ve| have)?|i(?:'ve| have)?)\s+(?:received|got)|thank(?:s| you)[^.!?\n]{0,40}\b(?:revis\w*|updat\w*|sending|shar\w*|quick))\b/i;
const ROUTE = /\b(?:through|via|on|in|using)\s+(?:the\s+|your\s+|our\s+)?(?:platform|app|chat|portal|dashboard)\b|\bnot (?:through|via|in) (?:this|the) (?:thread|email)\b/i;
export function receiptOrRouteOnly(text) {
  let own = ownWords(text);
  const sign = own.search(SIGN_OFF_LINE);
  if (sign > 0 && own.slice(0, sign).trim()) own = own.slice(0, sign);
  if (!own.trim() || own.length > 700 || /\?/.test(own) || hasNotes(own)) return false;
  // Gmail wraps lines mid-sentence: join single line breaks before splitting into sentences
  const parts = own.replace(/([^\n])\n(?!\s*\n)/g, '$1 ').split(/(?<=[.!?])\s+|\n+/).map((x) => x.trim()).filter(Boolean);
  let hit = false;
  const rest = parts.filter((x) => {
    if (/^(?:hi|hello|hey|dear)\b[^.!?]{0,60}[,!.]?$/i.test(x) || /^[\p{Extended_Pictographic}\p{P}\s\u200d\ufe0f]+$/u.test(x)) return false;
    if (RECEIPT.test(x) || ROUTE.test(x)) { hit = true; return false; }
    if (/^thank(?:s| you)\b[^.!?]{0,60}[.!]?\s*[\p{Extended_Pictographic}\ufe0f]*$/iu.test(x)) return false;
    if (/\b(?:get back to you|come back to you|let you know|keep you (?:posted|updated)|update you|be in touch)\b/i.test(x) && !/\b(?:approv|invoice|payment|contract)\w*/i.test(x)) return false;
    return true;
  });
  return hit && rest.length === 0;
}
// The brand only tells us it will come back to us ("they have a meeting tomorrow so I will have an update for you then",
// "if ElevenLabs decides to move forward, I'll get back to you"), with no question, no request and no notes: nothing is
// owed, so the hourly reply check drafts nothing. System check Dec 14 night: HubSpot x Duncan (Joe) and ElevenLabs x
// Valeri (Yulia) each got a "Needs you" reply that was only thanks and "we're ready whenever you are"; the afternoon
// check had already rejected a reply to Joe's same email. An approval, an attachment or a money line is never this. Pure.
export function updateComingOnly(text) {
  const own = ownWords(text);
  if (!own.trim() || own.length > 900 || /\?|https?:\/\//.test(own) || hasNotes(own) || brandAsks(own)) return false;
  if (/\b(?:approv\w*|go ahead|proceed|attach\w*|invoice|payment|brief|contract|script|publish\w*|post(?:ed|ing)? (?:date|it|the)|go live|once you|when you|after you|as soon as you)\b/i.test(own)) return false;
  return /\b(?:i|we)(?:'ll| will| shall)\s+(?:(?:have|send|share)\s+(?:an?\s+)?update|get back to you|come back to you|be in touch|let you know|update you|keep you (?:posted|updated)|revert|circle back|reach out)\b/i.test(own);
}
// The brand only tells us the timing moved ("the content is largely all fine, the client has asked for everything to go
// live in January ... they have had a bit of an internal shift there which has impacted timings"), with no question, no
// request, no notes and no day we could put on a card: it is news, nothing is owed, and the deal waits for their date.
// HubSpot x Duncan, Dec 21: Joe's notice got a Needs-you reply "we'll make a note of the January go-live and stand by";
// the night system check rejected it (rule 98; lesson "A brand saying it will come back to us needs no reply", seen 5
// times). A real date ("go live on January 6") or an ask still reaches Harsh. Pure.
const MONTH_WORD = '(?:jan(?:uary)?|feb(?:ruary)?|march|april|may|june|july|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
export function scheduleNoticeOnly(text) {
  let own = ownWords(text);
  const sign = own.search(SIGN_OFF_LINE);
  if (sign > 0 && own.slice(0, sign).trim()) own = own.slice(0, sign);
  if (!own.trim() || own.length > 900 || /\?|https?:\/\//.test(own) || hasNotes(own) || brandAsks(own)) return false;
  if (/\b(?:please|could you|can you|kindly|let (?:me|us) know|attach\w*|invoice|payment|paid|brief|contract|cancel\w*|not (?:going to )?(?:move|moving) forward|walk away)\b/i.test(own)) return false;
  // a day we could put on a card (Jan 6, 6th January, 2027-01-06, next Monday) is a date to record, not just news
  if (new RegExp(`\\b${MONTH_WORD}\\.?\\s+\\d{1,2}\\b|\\b\\d{1,2}(?:st|nd|rd|th)?\\s+(?:of\\s+)?${MONTH_WORD}\\b|\\b\\d{4}-\\d{2}-\\d{2}\\b|\\b(?:on|this|next)\\s+(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday)\\b`, 'i').test(own)) return false;
  return new RegExp(`\\bgo(?:ing)?[ -]live\\s+(?:in|until|after|from)\\s+(?:early\\s+|mid[- ]?|late\\s+)?(?:${MONTH_WORD}|the new year|next (?:month|year))\\b`, 'i').test(own)
    || /\b(?:pushed|pushing|push)\s+(?:\w+\s+){0,3}(?:back|out)\b|\b(?:postpon\w+|delayed|rescheduled)\b|\bimpacted (?:the )?timings?\b/i.test(own);
}
// The brand only says its feedback is coming ("Hi! I'll send you our feedback later today. Thanks for following up!"):
// no notes yet, so nothing goes to the editor and no "we've passed your notes to our editor" ack is sent. The word
// "feedback" alone used to fire video_changes_ack (Fotor x Chris, Dec 5: Marina's promise at 06:00 UTC got the ack at
// 07:32, two hours before her real notes arrived; afternoon system check). Pure.
export function feedbackComingLater(text) {
  const own = ownWords(text);
  if (!own.trim() || /https?:\/\//i.test(own)) return false;
  // A longer email still only promises feedback when it carries no notes of its own (Fotor x Duncan, Dec 7: Zoey's
  // "we've received the revised cut and will review it with our boss, we'll get back to you with our feedback", plus a
  // line about the Dec 15 deadline, got "we've passed your notes to our editor, revised cut in 1 to 2 working days";
  // night system check)
  if (own.length > 400 && (own.length > 1200 || hasNotes(own))) return false;
  return /\b(?:i'?ll|i will|we'?ll|we will|will|going to|gonna)\s+(?:send|share|get|give|provide|forward|pass)\b[^.!?\n]{0,40}\b(?:feedback|notes|comments|thoughts|changes|revisions)\b/i.test(own)
    || /\b(?:feedback|notes|comments)\b[^.!?\n]{0,25}\b(?:later|soon|shortly|tomorrow|by (?:monday|tuesday|wednesday|thursday|friday|eod|end of (?:the )?day|next week))\b/i.test(own)
    // "I'm still waiting for feedback from my team and expect to get back to you tomorrow" (SpeakOn AI x Chris, Dec 8:
    // read as video_feedback by both readers, the "passed your notes to our editor" ack went out and Cassie had to
    // write back that she had given no feedback yet; night system check)
    || (!hasNotes(own) && /\b(?:waiting|wait)\s+(?:for|on)\s+(?:the\s+|some\s+|our\s+)?(?:feedback|notes|comments|input)\b/i.test(own))
    || (!hasNotes(own) && /\b(?:feedback|notes|comments)\b[^.!?\n]{0,60}\bget\s+back\s+to\s+you\b/i.test(own))
    // "I'll review everything with our team and get back to you as soon as possible with any necessary revisions or
    // feedback" (VivaVideo x Duncan, Dec 17: got "thanks for the new round of notes, revised script in 2 to 3 days")
    || (!hasNotes(own) && /\bget\s+back\s+to\s+you\b[^.!?\n]{0,70}\b(?:feedback|notes|comments|revisions|changes|thoughts)\b/i.test(own));
}
// The brand says a NEW brief is coming later and sends no notes ("the brand feels quite a few revisions are needed ...
// the brand plans to provide a new brief in late December, I'll share it as soon as I receive it"). Nothing goes to
// the writer, no "thanks for the new round of notes, revised script in 2 to 3 working days" ack and no reply: the next
// move is theirs (rules 98 and 106; Vmake AI x Lindsay, Dec 18, the send check held the ack; afternoon system check). Pure.
export function newBriefComingLater(text) {
  const own = ownWords(text);
  if (!own.trim() || own.length > 1200 || /\?|https?:\/\//.test(own) || hasNotes(own)) return false;
  return /\b(?:will|plans? to|planning to|going to|intends? to)\s+(?:provide|send|share|give)\s+(?:you\s+|us\s+)?(?:a|the|an)\s+(?:new|updated|revised|fresh)\s+brief\b/i.test(own);
}
// Real change notes in an email: a numbered or bulleted list, or a direct ask to change something. Pure.
export function hasNotes(text) {
  const t = String(text || '');
  return /^\s*(?:\d+[.)]|[-*•])\s+\S/m.test(t)
    || /\b(?:please|could you|can you|kindly)\s+(?:\w+\s+){0,2}(?:change|replace|add|remove|update|fix|adjust|swap|cut|shorten|trim|move|increase|reduce|delete|include|display|show)\b/i.test(t);
}
// A sponsorship platform's automated nudge (Faved's "could you submit the topic?" with the creator score, "Issues
// detected: no live post") is done on the platform's deal page, never answered by email: Harsh already gets the owed
// ask (Weglot x Lindsay, Dec 1 morning check: the hourly reply check drafted "We're getting the topic submitted on the
// deal page now" to creators@faved.com, answering the 2nd partnership's nudge in the first deal's thread). Pure.
export function platformNudge(text) {
  const t = String(text || '');
  return /faved\.com\/(?:creators\/unsubscribe|creator-score)|Your creator score is \d+/i.test(t)
    || /^\s*(?:Hi [^\n]*\n+)?Issues detected:/im.test(t) && /submit the live links on your deal page/i.test(t);
}
// The brand's whole message is a closing pleasantry ("Sounds great, thanks for the update!") answering our own ack:
// replying would only start a ping-pong of thank-yous (Manyfast x Duncan, Nov 30 morning check: the hourly reply
// check drafted "Sounds great, thanks for the update!" back to Seungjoo's identical line). Pure.
// Bug hunter Dec 9 (Octo Browser x Duncan, Dec 8): "Thank you for your reply." with a "Best regards," sign-off and a
// title signature was not seen as a pleasantry, so the hourly reply check re-asked for the brief and the rate. Whatever
// follows a sign-off line ("Best regards", "Sincerely", "Best") is the signature, never a message.
const SIGN_OFF_LINE = /^\s*(?:best|best regards|regards|kind regards|warm regards|warmest regards|many thanks|thanks|thank you|cheers|sincerely|yours sincerely|all the best|best wishes)[,!.]?\s*$/im;
export function pleasantryOnly(text) {
  let own = ownWords(text);
  const sign = own.search(SIGN_OFF_LINE);
  if (sign > 0 && own.slice(0, sign).trim()) {
    // Only a real signature is dropped: a few short lines with no sentence in them ("Hi, Thanks! We need the invoice
    // by Friday." keeps its ask)
    const rest = own.slice(sign).split('\n').slice(1).map((l) => l.trim()).filter(Boolean);
    if (rest.length <= 5 && rest.every((l) => l.length <= 80 && !/[.!?](?:\s|$)/.test(l.replace(/\b[\w-]+\.(?:com|net|io|ai|co|org|app)\b/gi, '')))) own = own.slice(0, sign);
  }
  if (!own.trim() || /\?/.test(own)) return false;
  const lines = own.split(/\n+|(?<=[.!?])\s+/).map((l) => l.trim().replace(/[,!.]+$/, '')).filter(Boolean)
    .flatMap((l) => l.split(/,\s+/)).map((l) => l.trim()).filter(Boolean);
  return lines.length > 0 && lines.length <= 6 && lines.every((l) => PLEASANTRY.test(l) || /^(?:thanks|thank you)\b.{0,40}$/i.test(l) || /^[A-Z][a-z]+(?: [A-Z][a-z]+)?(?: \([\w ]+\))?$/.test(l)); // a sign-off name: "Seungjoo (Konan)"
}

// What the hourly reply is told. It never promises what we do not have: the first version said "say we will send it
// shortly", which wrote promise emails (Luma AI x Lindsay's account email, Holo x Valeri's "when was it seen") and the
// filler guard let them through because the instruction itself held "shortly" (night check, Nov 24; rules 4 and 6).
export const REPLY_NOTE = 'They are waiting on us. Answer what they said or asked, briefly and warmly. If they asked for something only Harsh can give (an account email or login, analytics, a date or time, where or when something was seen, a price, a signature), do not answer or promise that part at all: no "we are checking", no "we will send it". Never agree to new terms, prices or signatures.';
export const EDITOR_TURN = /\beditor\b|\bchanges\b|\brevised cut\b|\breshoot\b/i;
// true when a reply only acknowledges and promises to check, send or follow up later. Pure.
export function promiseOnly(body) {
  const t = String(body || '');
  return /\b(we('| a)re (checking|looking into|confirming|working on getting)|we('ll| will) (check|send|share|follow up|get back|confirm|look into)|we can (definitely )?check)\b/i.test(t) || /\bshortly\b/i.test(t)
    // "We are on it and will send the draft over as soon as it is ready" (Manyfast x Duncan, morning check Nov 25)
    || /\bwe('| a)re on it\b|\bas soon as (it('s| is)|possible|we can)\b/i.test(t)
    // System check Dec 19 afternoon (CapCut x Chris): Mia sent her own hook and "you may start filming once the revisions
    // are done"; the hourly check drafted "We'll get these hook revisions worked in and keep you posted with the updated
    // script" five days after we had already promised 2 to 3 working days. "Keep you posted/updated" is a promise too.
    || /\b(?:we(?:'ll| will)|will)\s+keep\s+you\s+(?:posted|updated|informed|in the loop)\b/i.test(t)
    || /\bwe(?:'ll| will) get (?:these|those|the|your) [^.\n]{0,40}\b(?:worked in|in|incorporated|added|done)\b[^.\n]{0,60}\b(?:and|then)\b/i.test(t)
    // System check, Dec 1 night: two "Needs you" replies promised work nobody on our side had confirmed, while the
    // brand's real ask (a date, a corrected invoice) was Harsh's and already had its own WhatsApp ask: Atoms x Lindsay
    // "We're preparing the website demo and design mockups now and will share them with you" and CapCut x Chris
    // "We'll review both documents and send you a corrected invoice" (rules 4, 6, 11 and 86). A "we're doing X ... and will
    // send it" or "we'll review/fix X ... and send" reply is the same promise.
    || /\bwe('| a)re (now |currently |already )?(preparing|putting together|pulling together|getting|working on|reviewing|updating|correcting|fixing|finali[sz]ing)\b[^.\n]{0,100}\b(and|then) (we )?(will|'ll) (send|share|get|provide|follow up)\b/i.test(t)
    || /\bwe('ll| will) (review|go through|look over|update|correct|fix|revise|prepare|put together|reissue|re-issue)\b[^.\n]{0,100}\b(and|then) (we )?(will |'ll )?(send|share|get back|provide|follow up)\b/i.test(t)
    || /\bwe('ll| will) send (you )?(a |the )?(corrected|revised|updated|new|amended) (invoice|w-?9|w-?8|contract|agreement)\b/i.test(t)
    // "I have shared your message with the team to confirm our production schedule" (bug hunter Dec 6, CapCut x Brad test case)
    || /\b(?:i|we)(?:'ve| have)?\s+(?:just\s+|already\s+)?(?:shared|passed|forwarded|sent|relayed)\s+(?:your|this|the)\s+(?:message|email|question|request|query|ask)\b[^.\n?]{0,30}?\b(?:with|to|on to|over to)\s+(?:the|our)\s+(?:\w+\s+)?team\b/i.test(t);
}

// true when a reply says nothing between the greeting and the sign-off beyond thanks and pleasantries ("That is great
// news that the script is approved", "Thanks for letting us know, we'll keep an eye out for their feedback"). Such a
// reply is never drafted: if the brand asked for something, the ask goes to Harsh; if it was only an acknowledgement, no
// reply is needed (morning check, Nov 25: five hollow replies in one day; Luma AI x Lindsay asked three times for the
// account email and got "great news" back; rules 61 and 77). Pure.
// Luma AI x Lindsay, Nov 28 03:31 UTC: Upendra only said the invoice was forwarded for Net 30 and the hourly check drafted
// "It was a pleasure working with you on this, and we look forward to future collaborations" as a Needs-you reply. A
// pleasure line is a pleasantry, so no reply is drafted (morning system check, Nov 28).
// System check Dec 9 morning: luma-lindsay-please-wait-ack-nov26 came back BROKEN after f607340 on "Hi Upendra, Understood.
// We will wait for your update." because 'Understood' was not a pleasantry, so a wait-only ack counted as a real reply.
const PLEASANTRY = /^(hi|hello|hey|dear)\b|^(best|thanks|thank you|cheers|regards|kind regards|warm regards)[,!.]?$|team$|^(thanks|thank you|many thanks|that('s| is) (great|wonderful|good)|great news|good news|we appreciate|appreciate|we('ll| will) keep an eye|we('re| are) (standing by|waiting)|we('ll| will) (stand by|wait)\b|we look forward|looking forward|we('re| are) (excited|glad|happy|thrilled)|glad|happy to hear|sounds (?:good|great|perfect|wonderful|lovely)|noted|understood|got it|perfect|great|(it|this) (was|has been|is) (a|an absolute|our) pleasure|it'?s been a pleasure|we (saw|got|received|have received|'ve received) your (message|email|note|update))\b/i;
// Whole sentences that say nothing: "That sounds great", "We are moving forward with the next steps and will be in
// touch soon", "We'll be in touch". Whole-line only, so a real update that starts the same way still counts as content.
// System check Dec 18 afternoon: luma-lindsay-invoice-forwarded-nov28 and atoms-lindsay-thanks-revised-not-ready-dec14
// were scored BROKEN on such drafts, which only thank the brand (rule 98).
// Bug hunter Dec 24: "That sounds great and we appreciate the update on the payment status" (the same case, BROKEN 03:56 UTC).
const EMPTY_LINE = /^(?:that sounds (?:good|great|perfect|wonderful|lovely)(?:,? and (?:thanks? (?:you )?for|we (?:really |truly )?appreciate|(?:really )?appreciate) (?:the|your) (?:update|note|message)[^.?!,]*)?[.!]?|we(?:'re| are) moving forward with (?:the )?next steps(?:,? and (?:we )?will be in touch(?: soon)?)?[.!]?|we(?:'ll| will) be in touch(?: soon| shortly)?[.!]?)$/i;
export function hollowReply(body) {
  const lines = String(body || '').replace(/<br\s*\/?>/gi, '\n').split(/\n+|(?<=[.!?])\s+/).map((l) => l.trim()).filter(Boolean);
  return lines.every((l) => PLEASANTRY.test(l) || WARM_SENTENCE.test(l) || (EMPTY_LINE.test(l) && !/\?/.test(l)));
}
// true when the brand's email asks us for something (a question or a request). Pure.
// Pure. "The script is approved ... please go ahead and film it" -> 'script_approved_ack'; anything else -> null
// Pure. The brand asks us to wait before filming or production (postpone, hold off, wait for our go-ahead)
export function productionHold(text) {
  const t = String(text || '').slice(0, 2500);
  return /\bpostpon\w*|\bhold off\b|\bput (it|this|the video|production) on hold\b|\bon hold\b|\bpause (the )?(production|filming|video)\b|\bwait (for|until) (our|my|the|their) (confirmation|go[- ]ahead|green light|approval|signal)|\bbefore (starting|you start|beginning|you begin|proceeding with) (the )?(video )?(production|filming|shooting)|\b(don'?t|do not|please don'?t) (start|begin) (filming|production|shooting)/i.test(t);
}

// "Once the video is uploaded, could you share the link with us here?" with nothing else asked (Manyfast x Duncan, Nov 28). Pure.
export function askShareLink(text) {
  const t = String(text || '').toLowerCase();
  if ((t.match(/\?/g) || []).length > 1) return false; // a second question needs a real answer
  return /(share|send)\s+(?:us\s+|me\s+)?(?:the\s+)?(?:live\s+|video\s+|post\s+)?link/.test(t) && /\b(once|when|after)\b[^.?!]{0,40}\b(uploaded|live|posted|published|up)\b/.test(t);
}

export function approvalAck(text) {
  const t = String(text || '').slice(0, 1500);
  if (productionHold(t)) return 'production_hold_ack';
  if (askShareLink(t)) return 'share_link_ack';
  if (/\bnot (?:yet )?approved\b|\bbefore (?:we|it'?s?) (?:can )?approv/i.test(t)) return null;
  const scriptOk = /\bscript\b[^.!?]{0,60}\bapproved\b|\bapprove(?:d)? the script\b|\bgo ahead and film\b|\bclear(?:ed)? to film\b/i.test(t);
  return scriptOk ? 'script_approved_ack' : null;
}

// A brand email this net deliberately leaves to Harsh (already asked on WhatsApp, a why-question, a promise-only or
// hollow draft) is a decision, not a failure. Bug hunter Dec 7: these went out through console.error, so they filled
// Vercel's runtime-error list (3 of the 10 groups in five hours) and hid real errors. They log as info now; a real
// failure (Notion, Gmail, the writer) still logs as an error. Pure.
export class HeldForHarsh extends Error {}
export function logLevel(err) { return err instanceof HeldForHarsh ? 'log' : 'error'; }

export function brandAsks(text) {
  return /\?|\b(please|could you|can you|kindly|let (me|us) know|share|send (us|me|over))\b/i.test(String(text || ''));
}

// The fixed change acknowledgement was refused only because the same one already went in this round. Pure.
export function ackRoundDone(why) {
  return /^the same reply already went in this thread/i.test(String(why || ''));
}
// The safety net that runs every hour (Harsh, Nov 24: "how can we keep missing replies, how many times do I have to
// point it out"; Manyfast x Duncan's script approval sat 14 hours with no answer). Whatever the email reader decided,
// a deal whose newest email is the brand's, 2+ hours old, with nothing waiting in Approvals, gets a reply drafted into
// Approvals for Harsh's Send, and Harsh gets one list in #pm-alerts. Each brand email is handled once: its time is
// stamped on the deal (Reply Check). Nothing is sent from here.
export async function sweepUnanswered({ hours = 1, days = 4, dry = false, max = 8 } = {}) {
  const items = await unanswered({ days });
  const { openDeals, discord } = await import('./briefs.js');
  const { createDraft, writeEmail } = await import('./outbox.js');
  const deals = await openDeals({ withClosed: true });
  const now = Date.now();
  const out = { sent: [], drafted: [], listed: [], skipped: [] };
  let made = 0;
  for (const it of items) {
    const deal = deals.find((d) => d.id === it.id);
    if (!deal) continue;
    const at = Date.parse(it.lastBrand || '') || Date.parse(it.date + 'T12:00:00+05:30');
    if (!Number.isFinite(at) || now - at < hours * 36e5) continue;
    if (it.draftWaiting) { out.skipped.push(`${it.deal}: a reply already waits in Approvals`); continue; }
    const page = await notion('GET', `/pages/${deal.id}`).catch(() => null);
    const stamp = plain(page?.properties?.['Reply Check']);
    const key = new Date(at).toISOString().slice(0, 16);
    if (stamp === key) continue;
    if (noReplyNeeded(it.text)) { out.skipped.push(`${it.deal}: no reply needed (reaction or notice)`); if (!dry) await stampReplyCheck(page, deal.id, key); continue; }
    if (dry) { out.listed.push(`${it.deal} (${it.date}): ${it.text.slice(0, 140).replace(/\s+/g, ' ')}`); continue; }
    let drafted = false;
    // Brand change notes (script or cut) get the fixed acknowledgement, sent now, never skipped (Harsh, Nov 26: Topview AI
    // x Lindsay round 2 sat unanswered because this net used to skip "the editor's work"; "we can't miss those emails")
    // ...but fixes on a post that is already live (a missing tag, the Story, the bio link) are no cut notes: no changes ack
    // (Luma AI x Lindsay and x Chris, Dec 20: "Lindsay has published the Reel ... fix these pending items" matched "fix"
    // and both got "revised cut within 1 to 2 working days" drafts; system check morning)
    const postLive = (await import('./inbox.js')).alreadyLiveNote(it.text);
    if (postLive) out.skipped.push(`${it.deal}: no changes ack, the brand asks for fixes on a post that is already live`);
    if (!postLive && (EDITOR_TURN.test(String(deal.nextAction || it.nextAction || '')) || /\b(feedback|changes?|revis|fix|notes?)\b/i.test(it.text))) {
      const ackKey = /script/i.test(`${deal.nextAction || ''} ${it.text.slice(0, 400)}`) && !/\b(video|cut|draft|edit)\b/i.test(it.text.slice(0, 400)) ? 'script_changes_ack' : 'video_changes_ack';
      try {
        const R = await import('./replytemplates.js');
        // Rule 110: an approval with one fix due today gets no "1 to 2 working days" ack; the rest of this net handles it
        const sameDay = ackKey === 'video_changes_ack' && R.sameDayApprovalFix(it.text);
        if (sameDay) out.skipped.push(`${it.deal}: no video_changes_ack on an approval with a fix due today (rule 110)`);
        const r = sameDay ? null : await R.sendTemplateToDeal(deal.id, ackKey, { from: it.from, since: new Date(at).toISOString() });
        if (r?.sent) { out.sent.push(`${it.deal} (${it.date}): fixed reply ${ackKey}`); await stampReplyCheck(page, deal.id, key); continue; }
        if (r?.why) out.skipped.push(`${it.deal}: ${ackKey} not sent (${String(r.why).slice(0, 100)})`);
        // This round's acknowledgement already went: the extra note rides with the earlier ones and the revised cut
        // answers it, never a second AI reply promising the cut (PM LESSONS 'One acknowledgement per round', Riverside x
        // Duncan, Dec 6: "we'll get the revised cut to you for final review before the go-live date")
        if (ackRoundDone(r?.why)) { out.skipped.push(`${it.deal}: ${ackKey} already went this round, the revised cut answers the new note`); await stampReplyCheck(page, deal.id, key); continue; }
      } catch (e) { console.error('unanswered ack', it.deal, e.message); }
    }
    // An approval ("the script is approved, please go ahead and film it") gets the fixed thank-you, sent now, never a
    // draft that waits (Harsh, Nov 26: Upfluence x Duncan's script approval sat on read behind a "Needs you" draft)
    if (approvalAck(it.text)) {
      try {
        const R = await import('./replytemplates.js');
        const ackKey = approvalAck(it.text);
        const r = await R.sendTemplateToDeal(deal.id, ackKey, { from: it.from, since: new Date(at).toISOString() });
        if (r?.sent) { out.sent.push(`${it.deal} (${it.date}): fixed reply ${ackKey}`); await stampReplyCheck(page, deal.id, key); continue; }
        if (r?.why) out.skipped.push(`${it.deal}: ${ackKey} not sent (${String(r.why).slice(0, 100)})`);
      } catch (e) { console.error('unanswered approval ack', it.deal, e.message); }
    }
    if (made < max && deal.threadId) {
      try {
        // A brand asking why we did something is Harsh's to answer (rule 84): listed for him, no draft
        const { asksWhyWe } = await import('./inbox.js');
        if (asksWhyWe(it.text)) throw new HeldForHarsh('a why-question, the answer is Harsh\'s');
        // System check Dec 3 (Dreamina x Chris, CapCut x Brad): the inbox had already asked Harsh on WhatsApp for the
        // answer (company or personal account; a draft date), then this net drafted a reply that answered it with
        // words nobody gave ("received through a company account", "the video draft this week"). Once Harsh has been
        // asked about this brand email, his swipe-reply writes the email (rule 6): no draft from here.
        if (await harshAskedAbout(deal.id, at)) throw new HeldForHarsh('Harsh was already asked on WhatsApp, his answer drafts the email');
        const mail = await writeEmail({ kind: 'Reply', deal, facts: { their_latest_message: it.text.slice(0, 2500), note: REPLY_NOTE } });
        // A reply that only promises a fact we do not have ("we are checking on the account email and will send it
        // over", "we'll share the details shortly") is not drafted: the brand's ask goes to Harsh in the list instead
        if (promiseOnly(mail.body)) throw new HeldForHarsh('only a promise, the ask needs Harsh');
        // Change notes get only the fixed acknowledgement (rule 5). When that ack was refused, the AI reply must not tell
        // the brand in its own words that the editor is on it: the notes may never have reached an editor (Atoms x Lindsay,
        // Dec 13: no Video Intake row, Harsh asked at 05:40, then this net drafted "we are working on the revised cut now")
        const { narratesEditorWork } = await import('./outbox.js');
        if (narratesEditorWork(mail.body)) throw new HeldForHarsh('it narrates the editor\'s work on change notes, which only get the fixed acknowledgement');
        // A price nobody gave is never drafted: the rate question is Harsh's (Teamily x Lindsay, $7,000, night check Nov 25)
        const { inventedAmounts } = await import('./outbox.js');
        if (inventedAmounts(mail.body, [it.text, JSON.stringify(deal)].join('\n')).length) throw new HeldForHarsh('a price nobody gave, the ask needs Harsh');
        if (hollowReply(mail.body)) {
          if (brandAsks(it.text)) throw new HeldForHarsh('only thanks, the ask needs Harsh');
          // A status update ("still waiting on our client") still gets the stage's fixed acknowledgement (Holo AI x Chris, Nov 25)
          const R = await import('./replytemplates.js'); const ack = R.statusAckFor(deal.stage);
          if (ack) { const r = await R.sendTemplateToDeal(deal.id, ack, { from: it.from, since: new Date(at).toISOString() }).catch(() => null); if (r?.sent) { out.sent.push(`${it.deal} (${it.date}): fixed reply ${ack}`); await stampReplyCheck(page, deal.id, key); continue; } }
          out.skipped.push(`${it.deal}: only an acknowledgement, no reply needed`); await stampReplyCheck(page, deal.id, key); continue;
        }
        const r = await createDraft({ kind: 'Reply', deal, subject: mail.subject || `Re: ${deal.threadSubject || deal.brand}`, body: mail.body, video: deal.linkedVideo, why: `Needs you: unanswered brand email from ${it.date} (the hourly reply check found no reply) · ${it.deal}` });
        drafted = !!r?.created; if (drafted) made++;
      } catch (e) { console[logLevel(e)]('unanswered draft', it.deal, e.message); }
    }
    (drafted ? out.drafted : out.listed).push(`${it.deal} (${it.date}): ${it.text.slice(0, 140).replace(/\s+/g, ' ')}`);
    await stampReplyCheck(page, deal.id, key);
  }
  if (!dry && (out.sent.length || out.drafted.length || out.listed.length)) {
    const lines = [...out.sent.map((l) => `• ✅ ${l} (sent now, was missed)`), ...out.drafted.map((l) => `• ✍️ ${l}`), ...out.listed.map((l) => `• ⚠️ ${l} (no draft, please reply)`)];
    await discord(`📭 **Brand emails nobody answered (1+ hour)**${out.drafted.length ? `\n${out.drafted.length} reply draft${out.drafted.length > 1 ? 's are' : ' is'} waiting in Approvals.` : ''}\n${lines.join('\n')}`.slice(0, 1950), 'pm').catch(() => {});
  }
  return out;
}
// The "already asked" marks lib/owed.js writes for one brand email: the inbox stamps the IST day of the email, the
// heartbeat's sweep the deal's Last Brand Reply day, so both are checked. Pure.
export function askMarks(dealId, at) {
  const t = Number(at);
  if (!dealId || !Number.isFinite(t)) return [];
  const utc = new Date(t).toISOString().slice(0, 10);
  const ist = new Date(t + 5.5 * 36e5).toISOString().slice(0, 10);
  return [...new Set([utc, ist])].map((d) => `${dealId} ${d}`);
}
async function harshAskedAbout(dealId, at) {
  const { DS } = await import('./tools.js');
  for (const mark of askMarks(dealId, at)) {
    const r = await notion('POST', `/data_sources/${DS.agentLog}/query`, { page_size: 1, filter: { and: [{ property: 'Event', title: { starts_with: 'Owed ask' } }, { property: 'Details', rich_text: { contains: mark } }] } }).catch(() => null);
    if ((r?.results || []).length) return true;
  }
  return false;
}
async function stampReplyCheck(page, id, key) {
  try {
    const ds = page?.parent?.data_source_id;
    if (ds && page && !page.properties?.['Reply Check']) await notion('PATCH', `/data_sources/${ds}`, { properties: { 'Reply Check': { rich_text: {} } } });
    await notion('PATCH', `/pages/${id}`, { properties: { 'Reply Check': { rich_text: [{ type: 'text', text: { content: key } }] } } });
  } catch (e) { console.error('reply check stamp', e.message); }
}
