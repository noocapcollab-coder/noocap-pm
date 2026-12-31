import { billState } from './billstate.js';
// Invoice guard (Harsh, Nov 16: "make sure we don't send wrong information to the brands").
// Every invoice is checked against what the brand and the creator actually wrote before it can be raised or sent:
//   1. payment details come only from the Creator Payment Details table, and only from a row Harsh marked Verified
//   2. the greeting names someone who signed one of the brand's emails, else "Hi there,"
//   3. the platforms on the deal are ones the brand asked for
//   4. the amount matches the agreed fee, the fee is in the emails, and the revenue sheet agrees
//   5. the billed-to company is one the brand gave us
//   6. posted links are real posts on the right platform, not used on another deal, and (YouTube) on the creator's
//      channel and posted after the deal began
// A contradiction blocks the invoice. Something that can't be checked (no emails on file) is shown as a warning on the
// Invoices page so Harsh looks at it before he clicks.
import { notion, plain, queryAll } from './notion.js';
import { DS } from './tools.js';

export const PAYMENT_DS = '41a508e9-9dda-8174-a6a4-000b93982149';
const norm = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9]+/g, '');
const words = (s) => String(s || '').toLowerCase().normalize('NFKD').replace(/[^a-z0-9@.]+/g, ' ');

// ---------- 1. payment details ----------
// The creator's own Billing Address, Tax ID and legal name are for contracts only: never printed on an invoice or in an
// invoice email (Harsh, Nov 18: Chris's Baltimore address and Tax ID must not go out with the invoice)
const PAY_FIELDS = [['Account Holder Name', 'Account holder'], ['Bank Name', 'Bank'], ['Account Number / IBAN', 'Account number / IBAN'], ['Routing / SWIFT / IFSC / Sort Code', 'Routing / SWIFT'], ['Account Type', 'Account type'], ['Bank Address', 'Bank address'], ['PayPal Email', 'PayPal'], ['Currency', 'Currency']];
export function paymentText(row) {
  return PAY_FIELDS.map(([k, label]) => (String(row?.[k] || '').trim() ? `${label}: ${String(row[k]).trim()}` : '')).filter(Boolean).join('\n');
}
export async function creatorPayment(creator) {
  const rows = await queryAll(PAYMENT_DS, undefined, { useCache: false }).catch(() => []);
  const r = rows.find((p) => norm(plain(p.properties?.Creator)) === norm(creator));
  if (!r) return { verified: false, text: '', source: '', url: '' };
  const row = Object.fromEntries(Object.keys(r.properties || {}).map((k) => [k, plain(r.properties[k])]));
  const text = paymentText(row);
  const verified = (row.Verified === true || row.Verified === '__YES__') && !!text && !!String(row.Source || '').trim();
  return { verified, text: verified ? text : '', source: String(row.Source || ''), url: r.url, method: row.Method || '' };
}
// Details someone typed in chat or on WhatsApp are kept for Harsh to check, never used until he ticks Verified
export async function savePendingPayment(creator, text, source) {
  const t = String(text || '').trim();
  if (!creator || !t) return false;
  const rows = await queryAll(PAYMENT_DS, undefined, { useCache: false }).catch(() => []);
  const r = rows.find((p) => norm(plain(p.properties?.Creator)) === norm(creator));
  const props = { 'Old Details (unverified)': { rich_text: [{ type: 'text', text: { content: t.slice(0, 1900) } }] }, Notes: { rich_text: [{ type: 'text', text: { content: `Given ${source || 'in chat'} on ${new Date().toISOString().slice(0, 10)}. Not used on invoices until you copy them into the fields above and tick Verified.`.slice(0, 1900) } }] } };
  if (r) await notion('PATCH', `/pages/${r.id}`, { properties: props });
  else await notion('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: PAYMENT_DS }, properties: { Creator: { title: [{ type: 'text', text: { content: creator } }] }, ...props } });
  return true;
}
// Bank or PayPal details written into an email body that aren't the creator's verified ones
const PAY_LINE = /\b(iban|swift|bic|routing|sort code|ifsc|account (?:number|no\.?|#)|acct|paypal)\b[^\n]*/gi;
export function strayPaymentDetails(body, verifiedText = '') {
  const v = norm(verifiedText);
  return [...String(body || '').replace(/<br\s*\/?>/gi, '\n').matchAll(PAY_LINE)].map((m) => m[0].trim())
    .filter((line) => { const digits = line.match(/[A-Z0-9@._-]{5,}/gi) || []; return digits.some((d) => !v.includes(norm(d))); });
}

// ---------- the brand's own words ----------
// Transcript lines: "📨 2026-11-12 · brand (Sophie Wilson <sophie@x.com>) · subject\ntext"
export function brandLines(convo) {
  return String(convo || '').split(/\n\n(?=📨 )/).filter((l) => /^📨 [^\n]*· brand \(/.test(l));
}
export function creatorLines(convo) {
  return String(convo || '').split(/\n\n(?=📨 )/).filter((l) => /^📨 [^\n]*· [^\n]*'s team ·/.test(l));
}

// ---------- 2. greeting ----------
// The first names that sign the brand's emails (sender name in the header, or a sign-off line)
export function brandSigners(convo) {
  const out = new Set();
  for (const l of brandLines(convo)) {
    const head = l.split('\n')[0];
    const from = (head.match(/· brand \(([^<)]+)/) || [])[1];
    if (from && /[a-z]/i.test(from) && !/@/.test(from)) out.add(from.trim().split(/\s+/)[0].replace(/["']/g, '').toLowerCase());
    const sign = l.match(/\n(?:best|thanks|thank you|regards|cheers|kind regards|best regards|warm regards|many thanks)[,!.]?\s*\n+\s*([A-Z][a-z]+)/i);
    if (sign) out.add(sign[1].toLowerCase());
  }
  return out;
}
// to: the addresses the email goes to. A name that is the local part of one of them (jun@manyfast.io -> Jun) is the
// person we're writing to, even before they have signed a message in the thread (Manyfast, Nov 17: "Hi Jun" became
// "Hi there" because Jun had only been copied in so far)
export function fixGreeting(body, convo, to = '') {
  const b = String(body || '');
  const m = b.match(/^(\s*(?:hi|hello|hey|dear)\s+)([A-Z][\w'-]+)(\s+and\s+[A-Z][\w'-]+)?(\s*[,!])/i);
  if (!m || /^there$/i.test(m[2])) return { body: b, changed: false };
  const names = [m[2], ...(m[3] ? [m[3].replace(/^\s+and\s+/i, '')] : [])];
  const signers = brandSigners(convo);
  for (const a of String(to || '').match(/[\w.+-]+(?=@)/g) || []) for (const part of a.split(/[._+-]/)) if (part.length >= 2) signers.add(part.toLowerCase());
  if (!signers.size) return { body: b, changed: false };
  if (names.every((n) => signers.has(n.toLowerCase()))) return { body: b, changed: false };
  return { body: b.replace(m[0], `${m[1].replace(/dear/i, 'Hi')}there${m[4]}`), changed: true, was: names.join(' and ') };
}

// ---------- 3-6 ----------
// "short-form videos" is a format, not YouTube Shorts (CapCut x Chris, Nov 30: "3 short-form videos" stopped the invoice
// with "the deal lists YouTube")
const PLATFORMS = [['YouTube', /youtube|\bshorts\b(?![-\s]form)|\byt\b/i], ['TikTok', /tik\s?tok/i], ['Instagram', /instagram|\bIG\b|\breels?\b/i]];
// How many videos the deliverables name: "3 short-form videos" is 3, "2 reels + 1 story" is 2, nothing is 0
export function videosIn(text) {
  // Any describing words between the number and the noun count: "3 promotional videos for CapCut APP" is 3 (CapCut x
  // Lindsay, Dec 10: "promotional" wasn't on the list, so the $2,000 invoice for 2 of 3 videos was stopped as "doesn't
  // match the agreed fee $3,000")
  const m = String(text || '').match(/\b(\d+)\s*(?:x\s*)?(?:[a-z][a-z-]*\s+){0,3}?(?:videos?|reels?|shorts|posts?|tiktoks?)\b/i);
  return m ? Number(m[1]) : 0;
}
export function platformsIn(text) {
  const t = String(text || '').replace(/\b(no|not|without|except)\s+(on\s+)?(tik\s?tok|youtube( shorts)?|instagram)\b/gi, '');
  return PLATFORMS.filter(([, re]) => re.test(t)).map(([n]) => n);
}
const money = (n) => `$${Number(n).toLocaleString('en-US')}`;
// "$1,200", "1200 USD", "USD 1,200", "$1.2k", "1.2K"
export function amountsIn(text) {
  const out = new Set();
  for (const m of String(text || '').matchAll(/(?:\$|usd\s*|us\$\s*)\s?(\d[\d,]*(?:\.\d+)?)\s*(k\b)?|(\d[\d,]*(?:\.\d+)?)\s*(k\b)?\s*(?:usd|dollars|\$)/gi)) {
    const n = Number(String(m[1] || m[3]).replace(/,/g, '')) * ((m[2] || m[4]) ? 1000 : 1);
    if (n >= 50) out.add(Math.round(n * 100) / 100);
  }
  return out;
}
// Instagram share links (/share/<code>) and Story links (/stories/<user>/<id>) count too (Luma AI × Chris, Nov 27: the
// Reel's share link and the Story link Upendra asked for blocked the invoice)
const POST_URL = { YouTube: /^https?:\/\/(www\.|m\.)?(youtube\.com\/(shorts\/|watch\?v=)[\w-]{11}|youtu\.be\/[\w-]{11})/i, Instagram: /^https?:\/\/(www\.)?instagram\.com\/((reel|reels|p|share)\/[\w-]+|stories\/[\w.]+\/\d+)/i, TikTok: /^https?:\/\/(www\.|vm\.|vt\.)?tiktok\.com\/(@[\w.]+\/video\/\d+|[\w]+\/?$)/i, Facebook: /^https?:\/\/(www\.|m\.)?(facebook\.com\/(share\/(r|v)\/[\w-]+|reel\/\d+|watch\/?\?v=\d+|[\w.]+\/videos\/\d+)|fb\.watch\/[\w-]+)/i };
export const platformOf = (u) => (/youtu/i.test(u) ? 'YouTube' : /instagram\.com/i.test(u) ? 'Instagram' : /tiktok\.com/i.test(u) ? 'TikTok' : /facebook\.com|fb\.watch/i.test(u) ? 'Facebook' : '');
export const youtubeId = (u) => (String(u).match(/(?:shorts\/|watch\?v=|youtu\.be\/)([\w-]{11})/) || [])[1] || '';

// The billing details were read from a file the brand sent (company info PDF, invoice template, signed contract, W-9)
export const fromBrandFile = (source) => /attach|template|contract|w-?9|w-?8|\.(xlsx?|csv|pdf|docx?)\b|\bfile\b/i.test(String(source || ''));

// Pure: everything that can be judged from the deal, the emails and what was looked up
// facts: { deal, bill, amount, pct, convo, paymentOk, otherDealLinks: Set, youtube: { [id]: { channelId, at } }, channels: [ids], revenue: [amounts] }
// The same post, whatever the tracking bits: YouTube watch links keep their v= id, everything else drops ?/# (Dec 23:
// every youtube.com/watch?v=... link became "youtube.com/watch", so SpeakOn x Chris's link "belonged" to Emergent's deal)
export function postKey(u) {
  const s = String(u || '').trim();
  const v = s.match(/youtube\.com\/watch\?(?:[^#]*&)?v=([\w-]+)/i);
  if (v) return `https://www.youtube.com/watch?v=${v[1]}`;
  return s.replace(/[?#].*$/, '').replace(/\/$/, '');
}

export const paidAmounts = (list) => billState({ stripeInvoices: list }).paid;

export function invoiceProblems(f) {
  const { deal = {}, bill, convo = '' } = f;
  const out = [];
  const add = (k, ok, t, block = !ok) => out.push({ k, ok, t, block: !ok && block });
  const brandText = brandLines(convo).join('\n\n');
  const anyText = String(convo || '');
  const haveEmails = brandLines(convo).length > 0;

  // 4. amount
  const rate = Number(deal.finalRate) || 0;
  const pct = Number(f.pct) || 100;
  const expect = Math.round(rate * pct) / 100;
  // A multi-video deal billed for the videos that are live: 2 of "3 short-form videos" at $3,000 is $2,000 (CapCut x
  // Chris, Nov 30: Mia asked for the invoice to cover only the first two published videos)
  const perVideo = videosIn(deal.deliverables);
  const share = f.amount != null && rate && perVideo > 1 && Math.abs(Number(f.amount) - expect) >= 0.5
    ? [...Array(perVideo - 1)].map((_, i) => i + 1).find((k) => Math.abs(Number(f.amount) - Math.round((rate * k) / perVideo * 100) / 100) < 0.5) : 0;
  // The brand itself asked for this amount in its emails ("please send a $2000 invoice"): never a contradiction
  const brandAsked = f.amount != null && rate && !share && Math.abs(Number(f.amount) - expect) >= 0.5 && amountsIn(brandText).has(Math.round(Number(f.amount) * 100) / 100);
  // The rest of a deal whose earlier invoices are already paid: $950 left of $1,900 after the first $950 (SpeakOn x
  // Chris, Dec 23: the second video's invoice was stopped as "doesn't match the agreed fee $1,900")
  const paidSoFar = paidAmounts(deal.stripeInvoices);
  const balance = f.amount != null && rate && !share && !brandAsked && paidSoFar > 0 && Math.abs(Number(f.amount) - (rate - paidSoFar)) < 0.5;
  if (balance) add('amount-match', true, `Amount ${money(f.amount)} is what's left of the ${money(rate)} fee after ${money(paidSoFar)} already paid`);
  else if (brandAsked) add('amount-match', true, `Amount ${money(f.amount)} is what the brand asked to be invoiced (${money(rate)} for the whole deal)`);
  else if (share) add('amount-match', true, `Amount ${money(f.amount)} covers ${share} of the ${perVideo} videos (${money(rate)} for all ${perVideo})`);
  else if (f.amount != null && rate) add('amount-match', Math.abs(Number(f.amount) - expect) < 0.5, Math.abs(Number(f.amount) - expect) < 0.5 ? `Amount ${money(f.amount)} matches the agreed fee${pct < 100 ? ` (${pct}% of ${money(rate)})` : ''}` : `Amount ${money(f.amount)} doesn't match the agreed fee ${pct < 100 ? `(${pct}% of ${money(rate)} = ${money(expect)})` : money(rate)}`);
  if (rate) {
    const said = amountsIn(anyText);
    if (!haveEmails) add('amount-emails', false, `Couldn't check ${money(rate)} against the emails (none on file for this deal)`, false);
    // a fee agreed on a call or on WhatsApp is real too: a warning Harsh ticks, not a stop
    else add('amount-emails', said.has(rate), said.has(rate) ? `${money(rate)} is the fee agreed in the emails` : `${money(rate)} isn't anywhere in the emails${said.size ? ` (they mention ${[...said].slice(0, 4).map(money).join(', ')})` : ''}. Check the fee on the deal`, false);
  }
  if ((f.revenue || []).length && rate) {
    // One Revenue row per video: two $1,800 rows are a $3,600 deal (Runway x Chris, Nov 23: the corrected invoice was
    // stopped with "Revenue sheet says $1,800 / $1,800, the deal says $3,600")
    const sum = f.revenue.reduce((n, a) => n + (Number(a) || 0), 0);
    // ...and the row of the video being invoiced matches this invoice: the second $950 of a 2 x $950 deal (SpeakOn x Chris, Dec 23)
    const ok = f.revenue.some((a) => Math.abs(a - rate) < 0.5) || Math.abs(sum - rate) < 0.5 || (f.amount != null && f.revenue.some((a) => Math.abs(a - Number(f.amount)) < 0.5));
    add('amount-revenue', ok, ok ? 'Revenue sheet agrees on the fee' : `Revenue sheet says ${f.revenue.map(money).join(' / ')}, the deal says ${money(rate)}${f.revenueLoose ? ' (rows matched by brand only, not this video: check)' : ''}`, !f.revenueLoose);
  }

  // 5. billed-to
  if (bill?.company_name && f.paidBefore) add('billing-source', true, `Billed to ${bill.company_name}, as on this deal's earlier invoice that the brand already paid`);
  else if (bill?.company_name && bill.by) add('billing-source', true, `Billed to ${bill.company_name} (entered by you on ${bill.at || 'the Invoices page'})`);
  // Read from a file the brand attached (their company info PDF), so it never shows up in the email text (CapCut x
  // Chris, Nov 30: GROWMAXVALUEINC came from Mia's attachment and the invoice was stopped as invented)
  // Any source that names a file the brand sent counts ("Sophie's invoice.xlsx template, Dec 7": CapCut x Lindsay, Dec 10,
  // the invoice was stopped as "GrowMaxValue Inc isn't in any of the brand's emails" though it came from her template)
  else if (bill?.company_name && fromBrandFile(bill.source)) add('billing-source', true, `Billed to ${bill.company_name}, from the company info the brand attached${bill.at ? ` (${bill.at})` : ''}`);
  else if (bill?.company_name) {
    // "Narrative Group LLC" from the signed contract, "Narrative Group" in Dori's signature: the legal suffix alone never
    // makes it invented (HoneyBook x Chris, Dec 7)
    // (only a name of two words or more: "Readdy Inc" stripped to "Readdy" would match the brand's own email address)
    const stripped = String(bill.company_name).replace(/[,.]?\s*\b(llc|l\.l\.c\.|inc|incorporated|ltd|limited|corp|corporation|co|gmbh|pte|plc|llp)\.?\s*$/i, '').trim();
    const bare = stripped.split(/\s+/).length >= 2 ? norm(stripped) : '';
    const found = [norm(bill.company_name), bare].filter((x) => x.length >= 4).some((n) => norm(brandText).includes(n) || norm(anyText).includes(n));
    if (!haveEmails) add('billing-source', false, `Couldn't check "${bill.company_name}" against the brand's emails (none on file)`, false);
    else add('billing-source', found, found ? `Billed to ${bill.company_name}, as the brand wrote it` : `"${bill.company_name}" isn't in any of the brand's emails. Bill only what they sent`);
  }

  // 3. platforms
  const onDeal = platformsIn(deal.deliverables);
  if (onDeal.length && haveEmails) {
    // Message bodies only: a thread subject the agency reuses ("Paid YouTube collaboration — Manyfast × Duncan") is not
    // what the brand asked for (Nov 17: the brief named Instagram, TikTok and Facebook, the subject said YouTube)
    const bodies = brandLines(convo).map((l) => l.replace(/^📨[^\n]*\n/, '').replace(/^\s*\*?(subject|re|fwd?)\b[^\n]*$/gim, '')).join('\n\n');
    const asked = platformsIn(bodies);
    const extra = onDeal.filter((p) => !asked.includes(p));
    // The emails on file may not include the first brief (Readdy, paytest Nov 16): only a brand that names OTHER
    // platforms contradicts the deal and stops it; emails that name none are a warning to check
    if (!extra.length) add('platforms', true, `Platforms match the brand's emails (${onDeal.join(', ')})`);
    else if (asked.length) add('platforms', false, `The deal lists ${extra.join(' and ')}, but the brand's emails only mention ${asked.join(' and ')}. Fix the deliverables`);
    else add('platforms', false, `Couldn't confirm ${onDeal.join(' and ')} from the brand's emails on file (they don't name a platform). Check the deliverables`, false);
  }

  // 6. posted links
  const links = String(deal.postedLinks || '').split(/\s+/).filter((u) => /^https?:\/\//.test(u));
  for (const u of links) {
    const p = platformOf(u);
    if (!p) { add(`link-${u}`, false, `${u} isn't an Instagram, YouTube, TikTok or Facebook link`); continue; }
    if (!POST_URL[p].test(u)) { add(`link-${u}`, false, `${u} doesn't look like a single ${p} post`); continue; }
    if (f.otherDealLinks?.has(postKey(u))) { add(`link-${u}`, false, `${u} is already the posted link of another deal`); continue; }
    const yt = p === 'YouTube' ? f.youtube?.[youtubeId(u)] : null;
    if (p === 'YouTube' && f.youtube) {
      if (!yt) { add(`link-${u}`, false, `${u} isn't a live YouTube video`); continue; }
      if ((f.channels || []).length && !f.channels.includes(yt.channelId)) { add(`link-${u}`, false, `${u} is on another YouTube channel, not ${deal.creator}'s`); continue; }
      if (deal.created && yt.at && Date.parse(yt.at) < Date.parse(deal.created) - 864e5) { add(`link-${u}`, false, `${u} was posted ${String(yt.at).slice(0, 10)}, before this deal began`); continue; }
    }
    add(`link-${u}`, true, `${p} link checked`);
  }

  // 1. payment details
  if (f.strayPayment?.length) add('payment', false, `The email has payment details that aren't ${deal.creator}'s verified ones (${f.strayPayment[0].slice(0, 60)}). Payments go through the pay link only`);
  return out;
}

// Loads what the checks need for one deal
export async function checkInvoice(deal, { amount, pct, body } = {}) {
  const { readBilling } = await import('./invoicing.js');
  const bill = readBilling(deal.billing);
  const convo = await (await import('./memory.js')).readTranscript(deal.id, 60000).catch(() => '');
  const pay = await creatorPayment(deal.creator).catch(() => ({ verified: false, text: '' }));
  const facts = { deal, bill, amount, pct, convo, strayPayment: body ? strayPaymentDetails(body, pay.text) : [], paidBefore: /\|\s*paid\s*\|/i.test(String(deal.stripeInvoices || '')) };
  // revenue sheet rows for this brand and creator
  try {
    const rows = await queryAll(DS.revenue);
    const mine = rows.filter((p) => norm(plain(p.properties?.Brand)).includes(norm(deal.brand).slice(0, 6)) && norm(plain(p.properties?.Creator)) === norm(deal.creator));
    // A creator can have several deals with one brand (Dreamina x Chris: $3,000 in October, $1,200 with ViralVibe and
    // $1,500 with Katlas in November). Harsh, Dec 6: the $1,200 invoice was stopped by the October $3,000 row. The rows
    // for this deal's own posted video decide; brand-only rows are a warning, not a stop.
    const linkKey = (u) => String(u || '').toLowerCase().replace(/^https?:\/\/(www\.)?/, '').replace(/[?#].*$/, '').replace(/\/+$/, '');
    const posted = new Set(String(deal.postedLinks || '').match(/https?:\/\/\S+/g)?.map(linkKey) || []);
    const byLink = mine.filter((p) => posted.has(linkKey(p.properties?.['Video Link']?.url || plain(p.properties?.['Video Link']))));
    facts.revenueLoose = !byLink.length;
    facts.revenue = (byLink.length ? byLink : mine).map((p) => Number(plain(p.properties?.['Amount USD']))).filter((n) => n > 0);
  } catch { facts.revenue = []; }
  // posted links already used on other deals
  const links = String(deal.postedLinks || '').split(/\s+/).filter((u) => /^https?:\/\//.test(u));
  if (links.length) {
    try {
      const deals = await queryAll(DS.deals);
      facts.otherDealLinks = new Set(deals.filter((p) => p.id.replace(/-/g, '') !== String(deal.id).replace(/-/g, '')).flatMap((p) => String(plain(p.properties?.['Posted Links']) || '').split(/\s+/)).filter(Boolean).map(postKey));
    } catch { /* checked next time */ }
    const ids = links.map(youtubeId).filter(Boolean);
    const key = process.env.YOUTUBE_API_KEY;
    if (ids.length && key) {
      try {
        const r = await fetch(`https://www.googleapis.com/youtube/v3/videos?part=snippet&id=${ids.join(',')}&key=${key}`).then((x) => x.json());
        if (!r.error) facts.youtube = Object.fromEntries((r.items || []).map((v) => [v.id, { channelId: v.snippet?.channelId, at: v.snippet?.publishedAt }]));
        const { POSTED_LINK_CREATORS } = await import('./postedlinks.js');
        const c = POSTED_LINK_CREATORS[deal.creator];
        facts.channels = c?.youtubeChannel ? [c.youtubeChannel] : [];
      } catch { /* checked next time */ }
    }
  }
  return { problems: invoiceProblems(facts), pay, bill, convo };
}

export const blocking = (problems) => problems.filter((p) => p.block);

// ---------- the brand can't pay by the Stripe link (Harsh, Nov 16) ----------
export const PENDING_PAY = 'Send payment details: brand pays by bank or PayPal';
// Invoices go out with the Stripe pay link only. When the brand answers that they pay only by bank transfer, wire or
// PayPal, the creator's verified details from Creator Payment Details are sent, never anything else.
// "wire" is a whole word only: Manyfast x Chris, Nov 20, Seungjoo's cut feedback praised the "wireframe-to-finished-UI
// transition" and the PM drafted Chris's bank details for the unpublished video's final invoice
// Luma AI x Lindsay, Dec 2 (system check): Upendra wrote "once we receive the payment from the brand, we'll immediately
// release your payment to your bank account" and the PM drafted Lindsay's bank details as if he had asked for them. Money
// going TO our bank account is a payout promise, not an ask for our details, so that phrase is taken out before the test.
const PAYOUT_TO_US = /\b(release|send|transfer|deposit|credit|pay|remit)\w*\b[^.\n]{0,60}\b(to|into|in)\s+(your|their|the creator'?s?|(lindsay|chris|brad|duncan|valeri|emtech)'?s?)\s+(bank( account)?|account)\b/gi;
// Dreamina x Chris, Dec 6 (PM LESSONS 'Pay the way the brand said it can pay'): Jenny wrote that their US entity does not
// process bank transfers and a PayPal link would be preferable. Both words were in the email, so asksOtherPayment said
// 'any' and the PM drafted Chris's bank details. A method the brand says it cannot use is never the one we send. Pure.
const NOT_ABLE = String.raw`(?:can'?t|cannot|can not|unable to|(?:does|do|is|are)(?:n'?t| not)(?: able to)?|won'?t|no longer)`;
const BANK_WORD = String.raw`(?:bank transfers?|bank payments?|wire transfers?|wires?|\bach\b|swift|iban)`;
export function refusedMethods(text) {
  const t = String(text || '');
  const out = [];
  const refuses = (word) => new RegExp(`\\b${NOT_ABLE}\\s+(?:\\w+\\s+){0,3}?${word}|${word}[^.\\n]{0,30}?\\b(?:(?:is|are)(?:n'?t| not)\\s+(?:possible|supported|accepted|an option|available)|not (?:possible|supported|accepted|an option))`, 'i').test(t);
  if (refuses(BANK_WORD)) out.push('Bank transfer');
  if (refuses('paypal')) out.push('PayPal');
  return out;
}
// A brand telling us how long ITS OWN transfer of our invoice takes ("The bank transfer may take up to two business
// days, and I'll share the payment confirmation") is paying our invoice, not asking for our bank details. System check
// Dec 31 (LitMedia x Duncan): Erica's note after the Stripe invoice went out raised "wants to pay by Bank transfer, send
// me the payment details" to Harsh. Such a sentence is dropped unless it also asks for something. Pure.
const OWN_TRANSFER_TIMING = /\b(?:the|our|this|a)\s+(?:bank\s+)?(?:transfer|wire(?:\s+transfer)?|payment|remittance)\s+(?:may|might|will|can|could|should|usually|typically|normally|generally)\s+(?:take|need|require)\b|\b(?:submitted|initiated|processing|queued|scheduled)\b[^.?!\n]{0,60}\b(?:payment|transfer|wire)\b/i;
const ASKS_US = /\?|\b(?:please|kindly|could you|can you|would you|let (?:me|us) know|send (?:us|me)|share your)\b/i;
export function dropOwnTransferNotes(text) {
  return String(text || '').split(/(?<=[.!?])\s+|\n+/).filter((s) => !(OWN_TRANSFER_TIMING.test(s) && !ASKS_US.test(s))).join(' ');
}
export function asksOtherPayment(text) {
  const t = dropOwnTransferNotes(String(text || '').replace(PAYOUT_TO_US, ' '));
  const refused = refusedMethods(t);
  if (refused.includes('Bank transfer') && !refused.includes('PayPal') && /paypal/i.test(t)) return 'PayPal';
  if (refused.includes('PayPal') && !refused.includes('Bank transfer') && /bank|\bwire\b|iban|swift|\bach\b/i.test(t)) return 'Bank transfer';
  if (!/(bank transfer|\bwire\b( transfer)?|\bach\b|swift|iban|bank (details|account|info)|banking (details|info)|paypal|payoneer|wise transfer|can'?t pay (by|with|through|via) (card|stripe|the link)|(don'?t|do not|cannot|can'?t) (use|accept|pay (by|with|through|via)) (stripe|card|credit card|the link)|only (pay|do) (by|via|through) (bank|wire|paypal))/i.test(t)) return null;
  if (/paypal/i.test(t) && !/bank|\bwire\b|iban|swift|\bach\b/i.test(t)) return 'PayPal';
  if (/bank|\bwire\b|iban|swift|\bach\b/i.test(t) && !/paypal/i.test(t)) return 'Bank transfer';
  return 'any';
}
// Only the fields for what they asked for: PayPal asked -> the PayPal email; bank asked -> the bank lines
export function detailsFor(row, want) {
  const bank = ['Account Holder Name', 'Bank Name', 'Account Number / IBAN', 'Routing / SWIFT / IFSC / Sort Code', 'Account Type', 'Bank Address', 'Currency'];
  const pick = want === 'PayPal' ? ['PayPal Email'] : want === 'Bank transfer' ? bank : [...bank, 'PayPal Email'];
  return paymentText(Object.fromEntries(pick.map((k) => [k, row?.[k]])));
}
export async function verifiedRow(creator, { raw = false } = {}) {
  const rows = await queryAll(PAYMENT_DS, undefined, { useCache: false }).catch(() => []);
  const r = rows.find((p) => norm(plain(p.properties?.Creator)) === norm(creator));
  if (!r) return null;
  const row = Object.fromEntries(Object.keys(r.properties || {}).map((k) => [k, plain(r.properties[k])]));
  const ok = (row.Verified === true || row.Verified === '__YES__') && String(row.Source || '').trim();
  return ok ? { ...row, url: r.url } : raw ? { ...row, unverified: true, url: r.url } : { unverified: true, url: r.url };
}
// What to send for what they asked: their method if it's on file; if not (PayPal asked, only a bank on file), the
// other one, with the email saying so plainly (paytest, Nov 16: the "PayPal details" email carried bank lines)
export function pickDetails(row, want) {
  const own = detailsFor(row, want);
  if (own) return { details: own, sent: want, instead: false };
  const other = want === 'PayPal' ? 'Bank transfer' : want === 'Bank transfer' ? 'PayPal' : 'any';
  const alt = detailsFor(row, other);
  return alt ? { details: alt, sent: other, instead: want !== 'any' } : { details: '', sent: want, instead: false };
}
// How an email names the details it carries. 'any' used to read as "bank transfer" even when the only detail on file was a
// PayPal address (Fotor x Duncan, INV-009, Dec 24). Pure.
export function payMethodName(row) {
  const bank = !!detailsFor(row, 'Bank transfer'), paypal = !!detailsFor(row, 'PayPal');
  return bank && paypal ? 'bank transfer or PayPal' : paypal ? 'PayPal' : 'bank transfer';
}
// True when the brand asked for one method and only the other is on file (pickDetails fell back). Pure.
export const askedMethodMissing = (pick) => !!pick?.instead;
export function paymentDetailsEmail({ name, creator, amount, number, details, want, asked, instead }) {
  const what = want === 'PayPal' ? 'PayPal details' : want === 'Bank transfer' ? 'bank details' : 'payment details';
  const lead = instead ? `${creator} doesn't take ${asked === 'PayPal' ? 'PayPal' : 'bank transfers'}, so here are ${creator}'s ${what} instead` : `Of course. Here are ${creator}'s ${what}`;
  return `Hi ${name || 'there'},\n\n${lead}${amount ? ` for the invoice of $${Number(amount).toLocaleString('en-US')}` : ''}${number ? ` (${number})` : ''}:\n\n${details}\n\n${number ? `Please add ${number} as the payment reference. ` : ''}Let us know once it's sent so we can confirm on our side.\n\nBest,\n${creator}'s Team`;
}
// Called on a brand email for a deal. Drafts the email (it always waits for Harsh's tap: Kind Invoice), or tells Harsh
// to fill and verify the row first. Returns a short note of what it did, or ''.
// System check, Dec 1 night (CapCut x Lindsay): Sophie wrote "for the bank transfer, please also complete the attached
// W-9 form and provide an invoice". No invoice had gone out yet, so she was asking US for an invoice, not for our bank
// details; the PM drafted "Here are Lindsay's bank details for the invoice of $3,000" (the full deal rate, though our
// email that morning had asked to bill $2,000 for the two posted videos). Bank or PayPal details only answer an invoice
// that really went out, and the amount is that invoice's, never the deal's rate. Pure.
export function paymentDetailsDue(deal) {
  return !!(String(deal?.invoiceNumber || '').trim() || deal?.invoiceSent || Number(deal?.invoiceAmount) > 0);
}
export const detailsAmount = (deal) => (Number(deal?.invoiceAmount) > 0 ? Number(deal.invoiceAmount) : 0);
export async function answerPaymentMethod(deal, email, { createDraft, say }) {
  const text = email.latest || email.text || '';
  const want = asksOtherPayment(text);
  if (!want || !deal?.id) return '';
  if (!paymentDetailsDue(deal)) return '';
  const row = await verifiedRow(deal.creator);
  const tableUrl = row?.url || 'https://app.notion.com/p/41a508e99dda8193a39ef54b60b3ee86';
  if (!row || row.unverified) {
    await say(`🏦 **${deal.brand} × ${deal.creator} wants to pay by ${want === 'any' ? 'bank transfer or PayPal' : want}**, but ${deal.creator} has no verified details yet. Fill ${deal.creator}'s row in Creator Payment Details exactly as ${deal.creator} sent them, tick Verified, and I'll draft the reply on the next run.\n→ ${tableUrl}`).catch(() => {});
    await notion('PATCH', `/pages/${deal.id}`, { properties: { 'Next Action': { rich_text: [{ type: 'text', text: { content: `${PENDING_PAY} (${want}). Fill and verify ${deal.creator}'s row in Creator Payment Details` } }] } } }).catch(() => {});
    return `brand wants ${want}; waiting for verified details`;
  }
  const pick = pickDetails(row, want);
  if (!pick.details) return '';
  // System check Dec 23 night (rule 115 again, Dreamina x Chris): Jenny asked for a PayPal invoice, Chris has no PayPal
  // on file, so pickDetails fell back to his bank details and the draft opened "Chris doesn't take PayPal", a claim
  // nobody made (our side had given a PayPal address that morning). A method the brand asked for that isn't on file
  // is Harsh's to supply: ask him once, never decline it for the creator or send the other method instead.
  if (askedMethodMissing(pick)) {
    await say(`🏦 **${deal.brand} × ${deal.creator} wants to pay by ${want}**, and ${deal.creator} has no ${want} details on file. Send me the ${want === 'PayPal' ? 'PayPal email or invoice link' : 'payment details'} to use and I'll draft the reply.\n→ ${tableUrl}`).catch(() => {});
    return `brand wants ${want}; not on file, asked Harsh`;
  }
  // The method on file is one the brand said it cannot use: ask Harsh once for a link of the method they can use
  if (refusedMethods(text).some((m) => pick.sent === m || pick.sent === 'any')) {
    await say(`🏦 **${deal.brand} × ${deal.creator} can't pay by ${refusedMethods(text).join(' or ')}** and asked for ${want === 'any' ? 'another way to pay' : want}, which ${deal.creator} has no details for on file. Send me the ${want === 'PayPal' ? 'PayPal pay link' : 'payment details'} to use (or the billing entity to invoice instead) and I'll draft the reply.\n→ ${tableUrl}`).catch(() => {});
    return `brand can't pay by ${refusedMethods(text).join(' or ')}; asked Harsh for a ${want} link`;
  }
  const first = (String(email.from || '').match(/^"?([A-Z][a-z]+)/) || [])[1] || '';
  const body = paymentDetailsEmail({ name: first, creator: deal.creator, amount: detailsAmount(deal), number: String(deal.invoiceNumber || '').split(/,\s*/).pop() || '', details: pick.details, want: pick.sent, asked: want, instead: pick.instead });
  const d = await createDraft({ kind: 'Invoice', deal, subject: `Re: ${String(email.subject || deal.threadSubject || '').replace(/^\s*(re:\s*)+/i, '')}`, body, why: `Needs you: ${deal.brand} asked to pay by ${want === 'any' ? 'bank transfer or PayPal' : want}. These are ${deal.creator}'s verified details from Creator Payment Details (source: ${String(row.Source).slice(0, 80)}). Check them and tap Send.` });
  return d?.created ? `${want} details drafted for approval` : '';
}

// Heartbeat: a deal waiting for verified details gets its reply drafted once Harsh ticks Verified
export async function retryPaymentDetails(deal, { createDraft, say }) {
  if (!String(deal.nextAction || '').startsWith(PENDING_PAY)) return '';
  const want = (String(deal.nextAction).match(/\((PayPal|Bank transfer|any)\)/) || [])[1] || 'any';
  const row = await verifiedRow(deal.creator);
  if (!row || row.unverified) return '';
  const pick = pickDetails(row, want);
  if (!pick.details || askedMethodMissing(pick)) return '';
  const body = paymentDetailsEmail({ name: '', creator: deal.creator, amount: detailsAmount(deal), number: String(deal.invoiceNumber || '').split(/,\s*/).pop() || '', details: pick.details, want: pick.sent, asked: want, instead: pick.instead });
  const d = await createDraft({ kind: 'Invoice', deal, subject: `Re: ${String(deal.threadSubject || '').replace(/^\s*(re:\s*)+/i, '')}`, body, why: `Needs you: ${deal.brand} asked to pay by ${want === 'any' ? 'bank transfer or PayPal' : want}. ${deal.creator}'s details are now verified in Creator Payment Details (source: ${String(row.Source).slice(0, 80)}). Check them and tap Send.` });
  if (d?.created || d?.skipped) await notion('PATCH', `/pages/${deal.id}`, { properties: { 'Next Action': { rich_text: [{ type: 'text', text: { content: 'Payment details waiting in Approvals for your tap' } }] } } }).catch(() => {});
  return d?.created ? 'payment details drafted' : '';
}
