import { billState, stamp, stampedThisBuild } from './billstate.js';
// Invoices raised in the creator's own Stripe account.
//
// How it runs (heartbeat, every 5 minutes):
//   1. A deal reaches a billing point: the upfront part once the deal is signed (when the payment terms have one),
//      the rest once the video is posted. No payment terms = the full fee when the video is posted.
//   2. No company details from the brand yet -> the PM drafts an email asking for them (Approvals, Harsh sends).
//      The inbox reads the brand's answer into the deal's Billing Details.
//   3. Billing details + the creator's connected Stripe -> the PM creates a DRAFT invoice in that Stripe account and
//      puts the email that sends it in Approvals. Nothing reaches the brand until Harsh approves.
//   4. On approval the invoice is finalized in Stripe, and the email goes out in the brand's thread with the pay
//      link and the PDF.
//   5. The heartbeat checks Stripe: when the brand pays, the deal is marked paid.
//
// Creators connect once on /api/pay?connect=<link>, pasting a restricted Stripe key (Customers + Invoices write).
// Keys are stored encrypted (AES-256-GCM, PAYMENT_KEYS_SECRET) in the Creator Payment Accounts database.
import { repostPending } from './adcodes.js';
import crypto from 'node:crypto';
import { notion, plain, queryAll } from './notion.js';
import { DS, istStamp } from './tools.js';
import { cutRule, cutPctFor } from './cut.js';
import { videoCount } from './briefs.js';

// Brands pay within 3 days of the invoice
export const DUE_DAYS = 3;
export const ACCOUNTS_DS = 'e0a99b3e-0e22-4fe1-941c-6b4c2ddb5e6e';
const rt = (s) => [{ type: 'text', text: { content: String(s || '').slice(0, 1990) } }];
const todayIST = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);
const addDays = (n) => new Date(Date.now() + 5.5 * 36e5 + n * 864e5).toISOString().slice(0, 10);
const daysSince = (d) => (d ? Math.floor((Date.parse(todayIST()) - Date.parse(String(d).slice(0, 10))) / 864e5) : Infinity);
const STAGE_ORDER = ['Inbound', 'Negotiating', 'Price Agreed', 'Signed', 'Brief Received', 'Script Sent', 'Script Approved', 'In Production', 'Submitted', 'Approved', 'Posted', 'Invoiced', 'Paid', 'Lost'];
const atOrAfter = (stage, target) => STAGE_ORDER.indexOf(stage) >= STAGE_ORDER.indexOf(target);

// ---------- secrets ----------
function secretKey() {
  const s = process.env.PAYMENT_KEYS_SECRET || '';
  if (s.length < 16) throw new Error('PAYMENT_KEYS_SECRET is not set in Vercel (any random string, 32+ characters)');
  return crypto.createHash('sha256').update(s).digest();
}
export function encrypt(text) {
  const iv = crypto.randomBytes(12);
  const c = crypto.createCipheriv('aes-256-gcm', secretKey(), iv);
  const enc = Buffer.concat([c.update(String(text), 'utf8'), c.final()]);
  return ['v1', iv.toString('base64'), c.getAuthTag().toString('base64'), enc.toString('base64')].join(':');
}
function decrypt(blob) {
  const [v, iv, tag, enc] = String(blob || '').split(':');
  if (v !== 'v1') throw new Error('stored key is unreadable');
  const d = crypto.createDecipheriv('aes-256-gcm', secretKey(), Buffer.from(iv, 'base64'));
  d.setAuthTag(Buffer.from(tag, 'base64'));
  return Buffer.concat([d.update(Buffer.from(enc, 'base64')), d.final()]).toString('utf8');
}
// Signed connect link for one creator (expires after 7 days), so only someone Harsh sends it to can connect
export function connectToken(creator, days = 7) {
  const exp = Date.now() + days * 864e5;
  const body = Buffer.from(JSON.stringify({ c: creator, exp })).toString('base64url');
  const sig = crypto.createHmac('sha256', secretKey()).update(body).digest('base64url');
  return `${body}.${sig}`;
}
export function readConnectToken(tok) {
  const [body, sig] = String(tok || '').split('.');
  if (!body || !sig) return null;
  const want = crypto.createHmac('sha256', secretKey()).update(body).digest('base64url');
  if (want.length !== sig.length || !crypto.timingSafeEqual(Buffer.from(want), Buffer.from(sig))) return null;
  const j = JSON.parse(Buffer.from(body, 'base64url').toString('utf8'));
  return j.exp > Date.now() ? j.c : null;
}

// ---------- Stripe ----------
// Empty strings are skipped, so a field Stripe should clear is sent as CLEAR (dropManualBankDetails, Dec 3)
export const CLEAR = '\u0000clear';
function form(obj, prefix = '', out = []) {
  for (const [k, v] of Object.entries(obj || {})) {
    if (v === CLEAR) { out.push(`${encodeURIComponent(prefix ? `${prefix}[${k}]` : k)}=`); continue; }
    if (v === undefined || v === null || v === '') continue;
    const key = prefix ? `${prefix}[${k}]` : k;
    if (typeof v === 'object' && !Array.isArray(v)) form(v, key, out);
    else if (Array.isArray(v)) v.forEach((x, i) => (typeof x === 'object' ? form(x, `${key}[${i}]`, out) : out.push(`${encodeURIComponent(`${key}[${i}]`)}=${encodeURIComponent(x)}`)));
    else out.push(`${encodeURIComponent(key)}=${encodeURIComponent(v)}`);
  }
  return out;
}
export async function stripe(key, method, path, params) {
  const body = params && method !== 'GET' ? form(params).join('&') : undefined;
  const q = params && method === 'GET' ? '?' + form(params).join('&') : '';
  const r = await fetch(`https://api.stripe.com/v1${path}${q}`, {
    method, headers: { Authorization: `Bearer ${key}`, 'Content-Type': 'application/x-www-form-urlencoded', 'Stripe-Version': '2024-06-20' }, body,
  });
  const j = await r.json().catch(() => ({}));
  if (!r.ok) throw new Error(`Stripe ${r.status}: ${j.error?.message || 'request failed'}`);
  return j;
}
// Check a pasted key can do what we need: list customers and invoices
export async function checkStripeKey(key) {
  if (!/^(rk|sk)_(live|test)_/.test(key)) throw new Error('That is not a Stripe secret or restricted key (it starts with rk_live_ or sk_live_)');
  await stripe(key, 'GET', '/customers', { limit: 1 });
  await stripe(key, 'GET', '/invoices', { limit: 1 });
  let name = '';
  try { const a = await stripe(key, 'GET', '/account'); name = a.business_profile?.name || a.settings?.dashboard?.display_name || a.email || a.id; } catch { /* restricted keys may not read the account */ }
  return { live: key.includes('_live_'), name: name || `Stripe key ••••${key.slice(-4)}` };
}

// ---------- creator accounts ----------
async function accountRow(creator) {
  const rows = await queryAll(ACCOUNTS_DS, { property: 'Creator', title: { equals: creator } }, { useCache: false });
  return rows.find((p) => plain(p.properties?.Status) === 'Connected') || rows[0] || null;
}
export async function saveStripeKey(creator, key) {
  const info = await checkStripeKey(key);
  const props = {
    Creator: { title: rt(creator) }, Provider: { select: { name: 'Stripe' } }, Account: { rich_text: rt(`${info.name}${info.live ? '' : ' (TEST mode)'}`) },
    Key: { rich_text: rt(encrypt(key)) }, Status: { select: { name: 'Connected' } }, 'Connected At': { date: { start: new Date().toISOString() } },
  };
  const old = await accountRow(creator);
  if (old) await notion('PATCH', `/pages/${old.id}`, { properties: props });
  else await notion('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: ACCOUNTS_DS }, properties: props });
  return info;
}
export async function creatorStripe(creator) {
  const row = await accountRow(creator);
  if (!row || plain(row.properties?.Status) !== 'Connected') return null;
  return { key: decrypt(plain(row.properties?.Key)), account: plain(row.properties?.Account) || 'Stripe' };
}

// ---------- the deal's billing ----------
export function readBilling(text) {
  try { const j = JSON.parse(text || ''); return j && realCompany(j.company_name) ? j : null; } catch { /* typed by hand, see below */ }
  // Typed by hand in Notion: "Company: X | Email: Y | Address: Z | Country: HK | Tax ID: ..." (pipes or new lines)
  const out = {};
  const KEYS = { company: 'company_name', 'company name': 'company_name', email: 'email', address: 'address', country: 'country_code', 'tax id': 'tax_id', vat: 'tax_id', contact: 'contact_name', attn: 'contact_name' };
  for (const part of String(text || '').split(/\s*[|\n]\s*/)) {
    const m = part.match(/^\s*([A-Za-z ]+?)\s*:\s*(.+)$/);
    const k = m && KEYS[m[1].toLowerCase().trim()];
    if (k) out[k] = m[2].trim();
  }
  return realCompany(out.company_name) ? out : null;
}
// A company name that is really an email line ("Email: jenny@viralvibe.llc" ends in .llc, so it passed as a company and
// Dreamina x Chris got Billing Details with no company, which stopped the billing reminders from Nov 27 with no invoice)
export function realCompany(name) {
  const n = String(name || '').trim();
  return !!n && !/@|^\s*(e-?mail|mobile|phone|tel|website|web)\s*:|https?:\/\/|\bwww\./i.test(n);
}
// Company details written out in the brand's own email ("Sure, here are our billing details: Datawizz Inc. (operating
// Gamut) / 360 Pine Street... / EIN: ..."), read without the AI. The AI reader missed them on Gamut x Lindsay (Nov 18),
// so the deal had no Billing Details and no invoice was raised although the brand had sent everything. Conservative:
// it needs a billing/invoice phrase and a line that ends in a company suffix, else null.
const CO_SUFFIX = /\b(inc|llc|l\.l\.c|ltd|limited|corp|corporation|co|gmbh|ag|bv|b\.v|s\.a|sas|sarl|pte|pty|plc|oy|ab|srl|s\.r\.l|kk|lp|llp)\.?(\s*\([^)]{0,60}\))?\s*$/i;
export function billingFromText(text, fromEmail = '') {
  const t = String(text || '');
  if (!/\b(billing|invoice|bill to|company details)\b/i.test(t)) return null;
  const lines = t.split(/\r?\n/).map((l) => l.replace(/^[\s>*-]+/, '').replace(/\s+/g, ' ').trim());
  const i = lines.findIndex((l) => l.length >= 3 && l.length <= 90 && CO_SUFFIX.test(l) && !/[?]/.test(l) && realCompany(l));
  if (i < 0) return null;
  const out = { company_name: lines[i] };
  const addr = [];
  for (let j = i + 1; j < Math.min(lines.length, i + 6); j++) {
    const l = lines[j];
    if (!l) { if (addr.length) break; continue; }
    const tax = l.match(/^(EIN|VAT(?: ?(?:ID|number|no\.?))?|Tax ?ID|TIN|GST(?:IN)?|ABN|UEN|CIF|NIF)\s*[:#]?\s*(.+)$/i);
    if (tax) { out.tax_id = `${tax[1].toUpperCase()} ${tax[2].trim()}`; continue; }
    if (/@|^(thanks|best|regards|please|cheers)/i.test(l)) break;
    if (/\d|,/.test(l) || addr.length) addr.push(l); else break;
  }
  if (addr.length) out.address = addr.join(', ');
  const m = (/(?:send|email|address)[^.\n]{0,40}?invoice[^.\n]{0,80}?\bto\s+([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/i.exec(t) || /invoice[^.\n]{0,80}?\bto\s+([\w.+-]+@[\w-]+(?:\.[\w-]+)+)/i.exec(t) || [])[1];
  out.email = m || (String(fromEmail).match(/[\w.+-]+@[\w.-]+\.\w+/) || [])[0] || null;
  return out;
}
// "Invoices must be sent to finance@x.com", "invoices are paid 30 days after they are sent to finance@x.com", "please
// send the invoice to ap@x.com": the address the brand wants invoices and payment follow-ups at (GetRamped, Nov 4)
export function billingEmailIn(text) {
  const t = String(text || '');
  const m = t.match(/\binvoices?\b[^.?!\n]{0,90}?\b(?:sent|send|submitted|submit|emailed|addressed|go(?:es)?|forwarded)\s+(?:directly\s+)?(?:to|at)\s+([\w.+-]+@[\w.-]+\.\w+)/i)
    || t.match(/\b(?:send|email|forward|address)\b[^.?!\n]{0,40}\binvoices?\b[^.?!\n]{0,20}\b(?:to|at)\s+([\w.+-]+@[\w.-]+\.\w+)/i);
  return m ? m[1].toLowerCase() : null;
}
// The invoice email on Billing Details, whether or not the company details are in yet
export function billingEmailOf(billing) {
  try { const j = JSON.parse(billing || ''); if (j?.email) return String(j.email).toLowerCase(); } catch { /* text */ }
  const m = String(billing || '').match(/(?:^|[|\n])\s*email\s*:\s*([\w.+-]+@[\w.-]+\.\w+)/i);
  return m ? m[1].toLowerCase() : null;
}
// Billing Details with this email set, whatever format it was in (JSON from the PM, or text typed by hand)
export function withBillingEmail(billing, email) {
  try { const j = JSON.parse(billing || ''); if (j && typeof j === 'object') return JSON.stringify({ ...j, email }); } catch { /* text */ }
  const txt = String(billing || '').trim();
  if (/(^|[|\n])\s*email\s*:/i.test(txt)) return txt.replace(/((?:^|[|\n])\s*email\s*:\s*)[^|\n]+/i, `$1${email}`);
  return txt ? `${txt} | Email: ${email}` : `Email: ${email}`;
}
// "50% upfront, 50% on publish" -> [{ part: 'upfront', pct: 50 }, { part: 'final', pct: 50 }]
export function invoiceParts(terms) {
  const t = String(terms || '').toLowerCase();
  const m = t.match(/(\d{1,3})\s*%\s*(?:up ?front|on sign|upon sign|at sign|on contract|in advance|advance|before|deposit|on approval of the script|upon script approval|on script approval)/) || t.match(/(?:up ?front|advance|deposit|on sign\w*)[^\d%]{0,20}(\d{1,3})\s*%/);
  const up = m ? Math.min(100, Number(m[1])) : 0;
  if (!up || up >= 100) return up >= 100 ? [{ part: 'upfront', pct: 100 }] : [{ part: 'final', pct: 100 }];
  return [{ part: 'upfront', pct: up }, { part: 'final', pct: 100 - up }];
}
// Days to pay, from the contract terms ("Net 30", "within fourteen (14) days", "payment within 14 days"), else null
const WORDS = { seven: 7, ten: 10, fourteen: 14, fifteen: 15, twenty: 20, thirty: 30, 'forty-five': 45, sixty: 60 };
export function termsDueDays(terms) {
  const t = String(terms || '').toLowerCase();
  const net = t.match(/\bnet[\s-]*(\d{1,3})\b/);
  if (net) return Number(net[1]);
  const within = t.match(/within\s+(?:([a-z-]+)\s*)?\(?(\d{1,3})?\)?\s*(?:calendar |business |working )?days/);
  if (within) return Number(within[2]) || WORDS[within[1]] || null;
  const n = t.match(/\b(\d{1,3})\s*days\b/);
  return n ? Number(n[1]) : null;
}
// When the brand says when it pays ("within 15 days of receiving the invoice", "net 30"), the day the payment is due.
// Counted from the invoice date when the terms run from the invoice (or say nothing), else from the day they said it.
// Pure. Emergent x Chris, Nov 26: invoice Nov 23 + 15 days = Dec 8, and no payment chase before then (Harsh).
export function dueFromTerms(terms, { invoiceSent, said } = {}) {
  const n = termsDueDays(terms);
  if (!n || n > 120) return null;
  const fromInvoice = /invoice|receiv|billing/i.test(String(terms || '')) || !/(post|publish|live|deliver|approv)/i.test(String(terms || ''));
  const base = String((fromInvoice && invoiceSent) || said || invoiceSent || '').slice(0, 10);
  if (!/^\d{4}-\d{2}-\d{2}$/.test(base)) return null;
  return new Date(Date.parse(base + 'T00:00:00Z') + n * 864e5).toISOString().slice(0, 10);
}
// The due days for an invoice raised now: the contract's days, except when the invoice is already late (the video went
// live longer ago than the contract gives to pay): then the short default, because the brand has had the time already
// (Topview: posted Sep 18, invoice only raised Nov 4, stays at 3 days, Harsh Nov 4)
export function dueDaysFor(deal, today = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10)) {
  const want = termsDueDays(deal.paymentTerms);
  if (!want) return DUE_DAYS;
  const live = String(deal.linksSent || deal.delivered || '').slice(0, 10);
  if (live && (Date.parse(today) - Date.parse(live)) / 864e5 > want) return DUE_DAYS;
  return want;
}
// Upfront is due once signed (or script approved when the terms say so); the rest once posted
// Video approved by the brand (stage Approved), not live yet, no company details on file and no final invoice yet
export function earlyBillingAsk(deal, list = []) {
  if (!deal || deal.stage !== 'Approved' || deal.paused || deal.channel === 'WhatsApp' || !deal.brandEmail) return false;
  if (!Number(deal.finalRate) || readBilling(deal.billing)) return false;
  return !list.some((i) => i.part === 'final' || i.part === 'extra');
}
// How many separate videos the posted links show. One video cross-posted to Facebook (or TikTok, Shorts) is still one
// video, so links are counted per platform and the busiest platform gives the count (CapCut x Chris BD-67, Nov 26: two
// Instagram reels plus video 1's Facebook share counted as 3 of 3 videos live, and a $3,000 invoice email was drafted
// while video 3 was still a script; bug hunter). Pure.
export function postedVideoCount(postedLinks = '') {
  const per = {};
  for (const raw of String(postedLinks || '').match(/https?:\/\/[^\s<>"')]+/g) || []) {
    const m = raw.match(/instagram\.com\/(?:reels?|p)\/|tiktok\.com\/.+\/video\/|youtube\.com\/shorts\/|facebook\.com\/(?:share\/r|reel)/i);
    if (!m) continue;
    const platform = m[0].toLowerCase().split('.com')[0];
    (per[platform] ||= new Set()).add(raw.replace(/[?#].*$/, '').replace(/\/+$/, '').toLowerCase());
  }
  return Math.max(0, ...Object.values(per).map((x) => x.size));
}
// A multi-video deal is not finished when its first video goes live. CapCut x Chris (BD-67, 3 videos for one fee): the
// deal went to Posted with video 1 and a "billing details for this $3,000 collaboration" email was drafted on Nov 19
// (rejected by Harsh) and again on Nov 22, while Mia was approving script 2 and asking for script 3 (system check).
// True while the deliverables name 2+ videos, fewer distinct reel links than that are recorded, and the deal's memory
// still says we owe a script, video, draft or cut. Pure.
export function videosStillOwed(deal = {}) {
  const n = videoCount({}, deal);
  if (n < 2) return false;
  if (postedVideoCount(deal.postedLinks) >= n) return false;
  const owe = (String(deal.memory || '').match(/We owe:([^\n<]*)/i) || [])[1] || '';
  return /\b(scripts?|videos?|drafts?|cuts?|film\w*|reels?)\b/i.test(owe);
}

export function partDue(deal, part, terms) {
  if (part === 'final') {
    // Split terms ("50% upon script approval, 50% after publication"): the final share needs the video live. The brand's
    // invoice request and the Invoiced stage both come from the UPFRONT share, so neither makes the final one due
    // (Manyfast x Chris, Nov 18: the upfront $750 went to Jun on Nov 17 and an hour later a second "initial $750"
    // invoice email for the final share was drafted, 11 days before the Nov 28 publication; system check)
    const split = invoiceParts(terms).some((p) => p.part === 'upfront' && p.pct < 100);
    const live = deal.stage === 'Posted' || !!deal.linksSent || /https?:\/\//.test(deal.postedLinks || '');
    if (split) return live && deal.stage !== 'Paid';
    return (deal.stage === 'Posted' && !videosStillOwed(deal)) || (deal.invoiceRequested && atOrAfter(deal.stage, 'Submitted') && deal.stage !== 'Paid') || (deal.stage === 'Invoiced' && /upfront \|/.test(deal.stripeInvoices || ''));
  }
  const atScript = /script approv/i.test(terms || '');
  return atScript ? atOrAfter(deal.stage, 'Script Approved') : atOrAfter(deal.stage, 'Signed') && deal.stage !== 'Price Agreed';
}
// "upfront | in_123 | sent | 1000\nfinal | in_456 | draft | 1000"
// What Stripe itself says about a deal's invoices: the only source that may call a deal paid without proof.
// Returns { known: false } when there is no Stripe invoice to look at, else { known, paid, open, dueDates }.
export async function stripeState(deal) {
  // Only real Stripe invoices (in_...): a payment recorded by hand ("upfront | by-hand | paid | 2000") isn't in Stripe
  const list = readInvoices(deal?.stripeInvoices || '').filter((i) => /^in_/.test(i.id || ''));
  if (!list.length) return { known: false };
  const acct = await creatorStripe(deal.creator).catch(() => null);
  if (!acct) return { known: false };
  const out = { known: true, paid: [], open: [] };
  for (const i of list) {
    try { const inv = await stripe(acct.key, 'GET', `/invoices/${i.id}`); (inv.status === 'paid' ? out.paid : out.open).push(i.id); } catch { out.open.push(i.id); }
  }
  out.allPaid = out.open.length === 0 && out.paid.length > 0;
  return out;
}

// Asked right before a payment reminder is written and again right before it is sent: does Stripe say this deal's invoices
// are paid? True only when Stripe answered for every sent invoice, at least one is paid and none is still open
// (Runway x Chris, Dec 28: a reminder went out 17 days after the money landed). Any doubt = false, so real chases still go.
export async function chasePaidInStripe(deal, look = null) {
  const list = readInvoices(deal?.stripeInvoices || '').filter((i) => !['draft', 'void'].includes(i.status));
  if (!list.length || list.some((i) => !/^in_/.test(i.id || '') && i.status !== 'paid')) return false;
  const real = list.filter((i) => /^in_/.test(i.id || ''));
  if (!real.length) return false;
  let get = look;
  if (!get) {
    const acct = await creatorStripe(deal.creator).catch(() => null);
    if (!acct) return false;
    get = (id) => stripe(acct.key, 'GET', `/invoices/${id}`);
  }
  let paid = 0;
  for (const i of real) {
    let st; try { st = (await get(i.id))?.status; } catch { return false; }
    if (st === 'paid') paid++; else if (st !== 'void') return false;
  }
  return paid > 0;
}

// The brand sent a payment receipt (bank transfer outside the Stripe link): close the deal's open Stripe invoices as
// "paid outside Stripe" so Stripe stops its own reminders and the books match. Never touches drafts or voided ones.
export async function closeStripePaidOutside(deal) {
  const list = readInvoices(deal?.stripeInvoices || '');
  const open = list.filter((i) => i.id && i.status === 'sent');
  if (!open.length) return [];
  const acct = await creatorStripe(deal.creator).catch(() => null);
  if (!acct) return [];
  const done = [];
  for (const i of open) {
    try {
      const inv = await stripe(acct.key, 'GET', `/invoices/${i.id}`);
      if (inv.status === 'open') await stripe(acct.key, 'POST', `/invoices/${i.id}/pay`, { paid_out_of_band: true });
      if (['open', 'paid'].includes(inv.status)) { i.status = 'paid'; done.push(i.id); }
    } catch (e) { console.error('close stripe invoice', i.id, e.message); }
  }
  if (done.length) await setDeal(deal.id, { 'Stripe Invoices': { rich_text: rt(writeInvoices(list)) } }).catch(() => {});
  return done;
}

// What a paid invoice brought in, in cents. Stripe reports amount_paid 0 on an invoice marked paid outside Stripe (Zeely AI x
// Duncan INV-003, Dec 31), so every "Paid: $..." note would have said $0; its total is the money then. Pure.
export function paidCents(inv = {}) {
  return Number(inv.amount_paid) || (inv.status === 'paid' && inv.paid_out_of_band ? Number(inv.total ?? inv.amount_due) || 0 : 0);
}

// How a paid invoice was paid. Pure. "bank transfer" = Stripe's receiving account (customer_balance), "card", or
// "marked paid" when the PM or a person closed it by hand after money arrived elsewhere.
export function paidHow(inv = {}) {
  if (inv.paid_out_of_band) return 'marked paid (outside Stripe)';
  const pi = typeof inv.payment_intent === 'object' && inv.payment_intent ? inv.payment_intent : {};
  const t = pi.latest_charge?.payment_method_details?.type || (pi.payment_method_types || []).join('/') || '';
  if (/customer_balance/.test(t)) return 'bank transfer';
  if (/us_bank_account|ach/.test(t)) return 'ACH debit';
  if (/card|link/.test(t)) return 'card';
  return t || 'unknown';
}

// Who the Stripe account the PM invoices from belongs to (Harsh, Dec 1: Chris's Stripe app showed a business account
// for INTENTIONAL CREATOR LLC while the invoice said CORD Creations). Read only, no bank numbers.
export async function creatorStripeIdentity(creator) {
  const acct = await creatorStripe(creator);
  if (!acct) throw new Error(`${creator}'s Stripe is not connected`);
  const a = await stripe(acct.key, 'GET', '/account').catch((e) => ({ error: e.message }));
  return { account: a.id || acct.account, business_name: a.business_profile?.name || '', display_name: a.settings?.dashboard?.display_name || '', legal_name: a.company?.name || [a.individual?.first_name, a.individual?.last_name].filter(Boolean).join(' '), business_type: a.business_type || '', statement: a.settings?.payments?.statement_descriptor || '', country: a.country || '', error: a.error || '' };
}

// Every paid invoice in a creator's Stripe with how it was paid (Harsh, Nov 30: "did we receive any amount through these
// Stripe bank details, which brand's amount"). Read only.
export async function creatorPayments(creator, { limit = 50 } = {}) {
  const acct = await creatorStripe(creator);
  if (!acct) throw new Error(`${creator}'s Stripe is not connected`);
  const r = await stripe(acct.key, 'GET', '/invoices', { status: 'paid', limit, 'expand[]': 'data.payment_intent.latest_charge' });
  return (r.data || []).map((inv) => ({
    number: inv.number, billed_to: inv.customer_name || inv.customer_email || '', amount: paidCents(inv) / 100,
    paid_at: inv.status_transitions?.paid_at ? new Date(inv.status_transitions.paid_at * 1000).toISOString().slice(0, 10) : '',
    how: paidHow(inv), line: (inv.lines?.data?.[0]?.description || '').slice(0, 80),
  }));
}

// An open invoice the brand paid outside Stripe (bank transfer, Tipalti, PayPal) marked paid in the creator's Stripe, so it
// leaves the unpaid list and nothing chases it (Harsh, Dec 3: Ramped paid 26000-0026 and 26000-0037 on Nov 5 via Tipalti).
// Only open invoices; nothing is emailed.
export async function markPaidOutside(creator, invoiceId, { dry = false } = {}) {
  const acct = await creatorStripe(creator);
  if (!acct) return { ok: false, error: `no Stripe for ${creator}` };
  const inv = await stripe(acct.key, 'GET', `/invoices/${invoiceId}`);
  if (inv.status !== 'open') return { ok: false, number: inv.number, status: inv.status, error: 'only an open invoice can be marked paid' };
  if (dry) return { ok: true, dry: true, number: inv.number, amount: (inv.amount_remaining || 0) / 100, billed_to: inv.customer_name || inv.customer_email };
  const r = await stripe(acct.key, 'POST', `/invoices/${invoiceId}/pay`, { paid_out_of_band: 'true' });
  return { ok: r.status === 'paid', number: r.number, status: r.status, amount: paidCents(r) / 100, billed_to: r.customer_name || r.customer_email };
}

// Every unpaid (open) invoice across all connected creators' Stripe accounts, oldest due first (Harsh, Dec 2: "a lot of
// invoices are not cleared"). Read only.
export async function openInvoicesReport() {
  const rows = await queryAll(ACCOUNTS_DS, undefined, { useCache: false }).catch(() => []);
  const out = [];
  const today = Date.now();
  for (const row of rows) {
    const creator = plain(row.properties?.Creator);
    if (!creator || plain(row.properties?.Status) !== 'Connected') continue;
    const acct = await creatorStripe(creator).catch(() => null);
    if (!acct) continue;
    const r = await stripe(acct.key, 'GET', '/invoices', { status: 'open', limit: 100 }).catch((e) => ({ error: e.message }));
    if (r.error) { out.push({ creator, error: String(r.error).slice(0, 120) }); continue; }
    for (const inv of r.data || []) {
      const due = inv.due_date ? new Date(inv.due_date * 1000).toISOString().slice(0, 10) : '';
      const sent = inv.status_transitions?.finalized_at ? new Date(inv.status_transitions.finalized_at * 1000).toISOString().slice(0, 10) : '';
      out.push({ creator, number: inv.number, billed_to: inv.customer_name || inv.customer_email || '', email: inv.customer_email || '',
        amount_due: (inv.amount_remaining ?? inv.amount_due ?? 0) / 100, sent, due, days_overdue: inv.due_date ? Math.floor((today - inv.due_date * 1000) / 864e5) : null,
        id: inv.id, line: (inv.lines?.data?.[0]?.description || '').slice(0, 80) });
    }
  }
  return out.sort((x, y) => (y.days_overdue ?? -999) - (x.days_overdue ?? -999));
}

// Which creators' Stripe accounts can take bank transfers on invoices (so wire payments land in Stripe and get matched)
export async function bankTransferReport() {
  const rows = await queryAll(ACCOUNTS_DS, undefined, { useCache: false }).catch(() => []);
  const out = [];
  for (const r of rows) {
    const creator = plain(r.properties?.Creator);
    if (!creator || plain(r.properties?.Status) !== 'Connected') continue;
    const acct = await creatorStripe(creator).catch(() => null);
    if (!acct) continue;
    const line = { creator, account: acct.account };
    try {
      const a = await stripe(acct.key, 'GET', '/account');
      line.country = a.country; line.currency = a.default_currency;
      line.bankTransfer = a.capabilities?.bank_transfer_payments || 'not requested';
    } catch (e) { line.error = String(e.message).slice(0, 120); }
    try {
      const c = await stripe(acct.key, 'GET', '/payment_method_configurations', { limit: 5 });
      const def = (c.data || []).find((x) => x.is_default) || (c.data || [])[0];
      if (def?.customer_balance) line.onInvoices = def.customer_balance.display_preference?.value || (def.customer_balance.available ? 'available' : 'unavailable');
    } catch (e) { line.configError = String(e.message).slice(0, 100); }
    out.push(line);
  }
  return out;
}

// The WhatsApp note Harsh forwards to the creator when a brand pays through Stripe
export function paidForwardText(deal, inv, part) {
  const amt = `$${(paidCents(inv) / 100).toLocaleString('en-US')}`;
  const day = new Date((inv.status_transitions?.paid_at || Date.now() / 1000) * 1000).toLocaleDateString('en-US', { month: 'long', day: 'numeric', timeZone: 'Asia/Kolkata' });
  const payer = inv.customer_name ? `, paid by ${inv.customer_name}` : '';
  const which = part === 'upfront' ? 'upfront payment' : part === 'final' ? 'final payment' : 'payment';
  // System check Dec 26 (afternoon): an invoice marked paid outside Stripe (the brand paid by Wise or bank, Luma AI x
  // Chris INV-009: NJ Agency's card limit failed on the Stripe link, so Upendra paid $675 + $625 by Wise) never "came in
  // through Stripe" and no Stripe payout brings it; the note said both, so the creator would wait for money already in.
  if (inv.paid_out_of_band) {
    return [
      `💸 *Payment received: ${deal.brand} × ${deal.creator}* · ${amt}`,
      '',
      `Hi ${deal.creator}, ${deal.brand}'s ${which} of ${amt} for your video was paid outside Stripe and the invoice was marked paid on ${day}${inv.number ? ` (invoice ${inv.number}${payer})` : payer}. It does not come through a Stripe payout, so please check the account it was sent to.`,
    ].join('\n');
  }
  return [
    `💸 *Payment received: ${deal.brand} × ${deal.creator}* · ${amt}`,
    '',
    `Hi ${deal.creator}, ${deal.brand}'s ${which} of ${amt} for your video came in through Stripe on ${day}${inv.number ? ` (invoice ${inv.number}${payer})` : payer}. It reaches your bank with Stripe's next payout.${inv.hosted_invoice_url ? `\nPaid invoice: ${inv.hosted_invoice_url}` : ''}`,
  ].join('\n');
}
// "open" (Stripe's own word, written by the by-hand invoice paths) is the same as "sent": the payment check only looked at
// "sent", so INV-007 (Runway x Chris, paid in Stripe on Dec 11) was never checked and was chased three more times.
export function readInvoices(text) {
  return String(text || '').split('\n').map((l) => l.split('|').map((x) => x.trim())).filter((a) => a[0] && a[1]).map(([part, id, status, amount]) => ({ part, id, status: status === 'open' ? 'sent' : status || 'draft', amount: Number(amount) || 0 }));
}
// NOOCAP's cut on a deal, from the Creator Cut table (no row = no cut, e.g. Chris; a deal older than the creator's
// "Cut From" date = no cut, e.g. Brad before January 2027)
export async function creatorCut(creator, deal = {}) {
  const rows = await queryAll(DS.cuts).catch(() => []);
  const r = rows.find((p) => String(plain(p.properties?.Creator) || '').trim().toLowerCase() === String(creator || '').trim().toLowerCase());
  if (!r) return 0;
  return cutPctFor(cutRule({ 'Cut Percent': plain(r.properties?.['Cut Percent']), 'Cut From': r.properties?.['Cut From']?.date?.start }), { dates: [deal.linksSent, deal.invoiceSent] });
}
export const paidNextAction = (cut) => (cut > 0 ? 'Collect NOOCAP cut' : 'Paid, nothing left to do (no NOOCAP cut)');
const writeInvoices = (list) => list.map((x) => `${x.part} | ${x.id} | ${x.status} | ${x.amount || ''}`).join('\n');

async function setDeal(dealId, props) { await notion('PATCH', `/pages/${dealId}`, { properties: props }); }

// Void a wrong invoice in the creator's Stripe and take it off the deal, so a corrected one can be raised (Harsh, Nov 23:
// Runway x Chris INV-001 went out with the wrong bank details). Stripe never deletes a finalized invoice; voiding cancels
// it and its pay link. Nothing is emailed to the brand.
export async function voidDealInvoice(dealId, invoiceId, { dry = false } = {}) {
  const { openDeals } = await import('./briefs.js');
  const deal = (await openDeals({ withClosed: true })).find((d) => d.id.replace(/-/g, '') === String(dealId).replace(/-/g, ''));
  if (!deal) throw new Error('deal not found');
  const list = readInvoices(deal.stripeInvoices);
  if (!list.some((x) => x.id === invoiceId)) throw new Error(`${invoiceId} is not on this deal`);
  const acct = await creatorStripe(deal.creator);
  if (!acct) throw new Error(`${deal.creator}'s Stripe is not connected`);
  const inv = await stripe(acct.key, 'GET', `/invoices/${invoiceId}`);
  if (inv.status === 'paid') throw new Error(`${inv.number || invoiceId} is already paid, it can't be voided`);
  if (dry) return { would_void: inv.number || invoiceId, status: inv.status, amount: inv.amount_due / 100, customer: inv.customer_name };
  const done = inv.status === 'draft' ? await stripe(acct.key, 'DELETE', `/invoices/${invoiceId}`) : await stripe(acct.key, 'POST', `/invoices/${invoiceId}/void`, {});
  await setDeal(deal.id, { 'Stripe Invoices': { rich_text: rt(writeInvoices(list.filter((x) => x.id !== invoiceId))) }, 'Pay Link': { url: null } });
  return { voided: inv.number || invoiceId, was: inv.status, now: done.status || 'deleted', amount: inv.amount_due / 100 };
}

// Invoice numbers run separately for each creator: INV-001, INV-002 ... (Duncan's and Lindsay's both start at INV-001).
// Every number used is kept in the deal's "Invoice Number" field (several per deal are comma-separated), whether the
// invoice went through Stripe or as a PDF sent by hand, so the next one is always the highest used + 1.
export const formatInvoiceNumber = (n) => `INV-${String(n).padStart(3, '0')}`;
export function highestInvoiceNumber(values = []) {
  let max = 0;
  for (const v of values) for (const m of String(v || '').matchAll(/INV[-\s]?(\d+)/gi)) max = Math.max(max, Number(m[1]));
  return max;
}
// Creators who number their invoices their own way. Valeri (Nov 9): plain numbers, the next one is 10000000016, then
// 10000000017 and so on. The next is the highest of these already used on her deals + 1, never below the start.
export const NUMBERING = { valeri: { first: 10000000016 } };
export function nextNumberFor(creator, values = []) {
  const own = NUMBERING[String(creator || '').trim().toLowerCase()];
  if (!own) return formatInvoiceNumber(highestInvoiceNumber(values) + 1);
  let max = 0;
  for (const v of values) for (const m of String(v || '').matchAll(/\b(\d{8,})\b/g)) max = Math.max(max, Number(m[1]));
  return String(Math.max(own.first, max + 1));
}
// Pure. The number after this one, in the same style ("INV-022" -> "INV-023", "10000000016" -> "10000000017").
export function bumpNumber(n) {
  const m = String(n).match(/^(.*?)(\d+)$/);
  if (!m) return `${n}-2`;
  return `${m[1]}${String(Number(m[2]) + 1).padStart(m[2].length, '0')}`;
}
export async function nextInvoiceNumber(creator) {
  const rows = await queryAll(DS.deals, { property: 'Creator', select: { equals: creator } }, { useCache: false });
  return nextNumberFor(creator, rows.map((p) => plain(p.properties?.['Invoice Number'])));
}
// The creator's own VAT number, read from "VAT number: BG208339346" in their Company Details (Creator Cut), printed on
// every invoice as its own field. "VAT ID: none" means none.
export function sellerVat(companyDetails) {
  const m = String(companyDetails || '').match(/\bVAT(?:\s*(?:number|no\.?|id|#))?\s*[:\-]\s*([A-Z]{2}[A-Z0-9]{6,14})\b/i);
  return m ? m[1].toUpperCase() : '';
}
async function invoiceFields(creator, bill = {}) {
  const vat = sellerVat((await creatorBilling(creator).catch(() => ({}))).company);
  return [vat ? { name: 'VAT number', value: vat } : null, bill.tax_id ? { name: 'Client Tax ID', value: String(bill.tax_id).slice(0, 140) } : null, bill.contact_name ? { name: 'Attn', value: String(bill.contact_name).slice(0, 140) } : null].filter(Boolean);
}
async function recordInvoiceNumber(dealId, number) {
  const page = await notion('GET', `/pages/${dealId}`);
  const had = plain(page.properties?.['Invoice Number']) || '';
  await setDeal(dealId, { 'Invoice Number': { rich_text: rt([had, number].filter(Boolean).join(', ')) } });
}

// Draft a Stripe invoice in the creator's account for one part of the deal
// The creator's bank details written out, from the deal's "Payment Details" field or the creator's setting in Vercel
// (PAYMENT_DETAILS_DUNCAN etc.), for brands that pay by bank transfer
// The creator's own company and payment details, kept on their row in Creator Cut (Duncan: The Build Room Inc., PayPal)
export async function creatorBilling(creator) {
  const rows = await queryAll(DS.cuts).catch(() => []);
  const r = rows.find((p) => String(plain(p.properties?.Creator) || '').trim().toLowerCase() === String(creator || '').trim().toLowerCase());
  return { company: String(plain(r?.properties?.['Company Details']) || '').trim(), payment: String(plain(r?.properties?.['Payment Details']) || '').trim() };
}
// A creator's bank or PayPal details, saved once for every future invoice (Creator Cut row; one is added for a creator
// who has none yet, with no cut). Before Nov 5 the WhatsApp flow saved them only on the one deal, so it asked again.
export async function saveCreatorPayment(creator, text, source = 'in chat') {
  // Kept for Harsh to check in Creator Payment Details; never used on an invoice until he ticks Verified (Nov 16)
  const { savePendingPayment } = await import('./invoiceguard.js');
  return savePendingPayment(creator, text, source);
}
export async function oldSaveCreatorPayment(creator, text) {
  const t = String(text || '').trim();
  if (!creator || !t) return false;
  const rows = await queryAll(DS.cuts, undefined, { useCache: false }).catch(() => []);
  const row = rows.find((p) => String(plain(p.properties?.Creator) || '').trim().toLowerCase() === String(creator).trim().toLowerCase());
  const pay = { 'Payment Details': { rich_text: rt(t) } };
  if (row) { await notion('PATCH', `/pages/${row.id}`, { properties: pay }); return true; }
  for (const creatorProp of [{ title: rt(creator) }, { select: { name: creator } }, { rich_text: rt(creator) }]) {
    try { await notion('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: DS.cuts }, properties: { Creator: creatorProp, ...pay } }); return true; } catch { /* try the next property type */ }
  }
  return false;
}
// What the invoice PDF and email carry as text: who is billing and how to pay. Brands' finance teams need this in
// writing (Mediacube: "should be in text, QR codes or links don't work")
export async function invoiceText(deal, { withPayment = false } = {}) {
  const cb = await creatorBilling(deal?.creator).catch(() => ({ company: '', payment: '' }));
  // Payment details only from the Creator Payment Details table, and only a row Harsh marked Verified (INV-001, Nov 10:
  // details that weren't Chris's went on his invoice and the money went to someone else)
  const { creatorPayment } = await import('./invoiceguard.js');
  // Stripe invoices are paid through the pay link: bank or PayPal details go only on a PDF for an upload platform, or in
  // a reply when the brand asks for them (Harsh, Nov 16: "first the Stripe link... if they want bank details, share them")
  const pay = withPayment ? (await creatorPayment(deal?.creator).catch(() => ({ text: '' }))).text : '';
  return [cb.company ? `From:\n${cb.company}` : '', pay ? `Payment details:\n${pay}` : ''].filter(Boolean).join('\n\n');
}
// Only verified rows of the Creator Payment Details table: details on the deal, in Creator Cut or in Vercel are never
// printed (Nov 16). Async now, so every caller waits for the table.
export async function paymentDetails(deal) {
  const { creatorPayment } = await import('./invoiceguard.js');
  return (await creatorPayment(deal?.creator).catch(() => ({ text: '' }))).text;
}

// Does this creator's Stripe put its own bank-transfer details (customer_balance) on invoices? Then those are the only
// bank details the PDF needs.
export async function stripeBankTransferOn(creator) {
  const acct = await creatorStripe(creator);
  if (!acct) return false;
  // The account's bank-transfer capability is what makes Stripe print its own bank block on the invoice PDF (INV-009,
  // Lindsay: the payment method configuration didn't say so, the capability did)
  const a = await stripe(acct.key, 'GET', '/account').catch(() => ({}));
  if (a?.capabilities?.bank_transfer_payments === 'active') return true;
  const c = await stripe(acct.key, 'GET', '/payment_method_configurations', { limit: 5 }).catch(() => ({ data: [] }));
  const def = (c.data || []).find((x) => x.is_default) || (c.data || [])[0];
  return !!(def?.customer_balance?.available && def.customer_balance.display_preference?.value !== 'off');
}
// Take our own bank details off an invoice that Stripe already prints its bank block on (the footer can be changed on an
// open invoice). Returns the fresh PDF.
export async function dropManualBankDetails(creator, invoiceId) {
  const acct = await creatorStripe(creator);
  if (!acct) throw new Error(`${creator}'s Stripe is not connected`);
  const text = await invoiceText({ creator }, { withPayment: false });
  let inv = await stripe(acct.key, 'POST', `/invoices/${invoiceId}`, { footer: text.slice(0, 4900) || CLEAR, metadata: { pdf_platform: CLEAR } });
  for (let i = 0; i < 5 && inv.invoice_pdf == null; i++) inv = await stripe(acct.key, 'GET', `/invoices/${invoiceId}`);
  const r = inv.invoice_pdf ? await fetch(inv.invoice_pdf) : null;
  return { number: inv.number, status: inv.status, pdf: r?.ok ? Buffer.from(await r.arrayBuffer()).toString('base64') : null };
}

// Lines a brand's finance team asks to see on the invoice (ViralVibe x Chris, Dec 14: publishing date, account, post link,
// payee), as Stripe custom fields: at most 4, name up to 40 and value up to 140 characters each
export function cleanExtraFields(fields) {
  return (Array.isArray(fields) ? fields : [])
    .map((f) => ({ name: String(f?.name || '').trim().slice(0, 40), value: String(f?.value || '').trim().slice(0, 140) }))
    .filter((f) => f.name && f.value);
}
// The post the brand is paying for, printed on every invoice: finance teams reject invoices without the publishing date,
// account and link (Dreamina x Chris, ViralVibe's "Important Invoice Requirements", Dec 14; INV-013 went without them
// and the reissue waited 7 days). Pure.
export const IG_HANDLES = { chris: 'thechriscordero', lindsay: 'lindsay.ai', valeri: 'valeridoesai', 'david iya': 'davidiya.co' };
export function publishMemo(deal = {}, postDate = '') {
  const links = [...new Set(String(deal.postedLinks || '').match(/https?:\/\/[^\s)\]]+/g) || [])];
  if (!links.length) return '';
  const day = (String(deal.postedLinks).match(/published\s+(\d{4}-\d{2}-\d{2})/i) || [])[1] || String(postDate || '').slice(0, 10);
  const nice = day ? new Date(`${day}T00:00:00Z`).toLocaleDateString('en-US', { month: 'long', day: 'numeric', year: 'numeric', timeZone: 'UTC' }) : '';
  const story = links.map((u) => u.match(/instagram\.com\/stories\/([\w.]+)/i)?.[1]).find(Boolean);
  const handle = story || IG_HANDLES[String(deal.creator || '').toLowerCase()] || '';
  const ig = links.some((u) => /instagram\.com/i.test(u));
  const memo = (ls) => [nice && `Publishing date: ${nice}`, handle && ig && `Publishing account: https://www.instagram.com/${handle}/`, `Publishing link${ls.length > 1 ? 's' : ''}: ${ls.join(' , ')}`].filter(Boolean).join('\n');
  // Stripe takes 500 characters here. Eight links (Runway x Chris, two videos on four platforms, Jan 1) made it refuse the
  // whole invoice, so Instagram links come first and the ones that don't fit are left to the email
  const max = 420, fit = [];
  if (memo(links).length <= max) return memo(links);
  for (const u of [...links].sort((x, y) => /instagram\.com/i.test(y) - /instagram\.com/i.test(x))) if (memo([...fit, u]).length <= max) fit.push(u);
  return fit.length ? memo(fit) : memo(links).slice(0, max);
}

async function postMemo(deal) {
  let postDate = '';
  const id = (String(deal.linkedVideo || '').match(/([0-9a-f]{32})(?:\?|$)/i) || [])[1];
  if (id && !/published\s+\d{4}/i.test(deal.postedLinks || '')) { try { const c = await notion('GET', `/pages/${id}`); postDate = c.properties?.['POST DATE']?.date?.start || ''; } catch { /* the link still goes */ } }
  return publishMemo(deal, postDate);
}

export async function createStripeInvoice(deal, part, pct, { amountUsd, billing, number: givenNumber, dueDays, withPayment = false, fields: extraFields = [] } = {}) {
  const acct = await creatorStripe(deal.creator);
  if (!acct) throw new Error(`${deal.creator}'s Stripe is not connected`);
  const bill = billing || readBilling(deal.billing);
  if (!bill) throw new Error('no billing details from the brand yet');
  const amount = amountUsd ? Math.round(Number(amountUsd) * 100) : Math.round(Number(deal.finalRate) * pct); // cents
  if (!amount) throw new Error('the deal has no Final Rate USD');
  const customer = await stripe(acct.key, 'POST', '/customers', {
    name: bill.company_name, email: bill.email || deal.brandEmail,
    address: bill.address ? { line1: String(bill.address).slice(0, 200), country: bill.country_code || undefined } : undefined,
    metadata: { noocap_deal: deal.id, brand: deal.brand },
  });
  const label = `${deal.deliverables || 'Sponsored video'} (${deal.creator} x ${deal.brand})`.slice(0, 480);
  let number = givenNumber || await nextInvoiceNumber(deal.creator);
  const text = await invoiceText(deal, { withPayment }).catch(() => '');
  // A number Stripe already holds (a voided or cancelled invoice whose number was cleared from Notion, Fotor x Chris
  // INV-022, Dec 22) is skipped for the next free one instead of failing (SpeakOn x Chris, Dec 23)
  const description = [pct < 100 ? `${part === 'upfront' ? 'Upfront' : 'Final'} payment, ${pct}% of the agreed fee` : '', part === 'upfront' ? '' : await postMemo(deal)].filter(Boolean).join('\n\n') || undefined;
  const customFields = [...cleanExtraFields(extraFields), ...await invoiceFields(deal.creator, bill)].slice(0, 4);
  const body = (n) => ({
    number: n,
    customer: customer.id, collection_method: 'send_invoice', days_until_due: dueDays > 0 ? dueDays : DUE_DAYS, currency: 'usd', auto_advance: 'false', pending_invoice_items_behavior: 'exclude',
    description,
    custom_fields: customFields,
    // Payment details as plain text on the PDF: some finance teams can't use pay links or QR codes (Mediacube)
    ...(text ? { footer: text.slice(0, 4900) } : {}),
    metadata: { noocap_deal: deal.id, part, ...(withPayment ? { pdf_platform: '1' } : {}) },
  });
  let inv;
  for (let tries = 0; ; tries++) {
    try { inv = await stripe(acct.key, 'POST', '/invoices', body(number)); break; } catch (e) {
      if (givenNumber || tries >= 5 || !/already used by another invoice/i.test(String(e.message || e))) throw e;
      number = bumpNumber(number);
    }
  }
  await stripe(acct.key, 'POST', '/invoiceitems', { customer: customer.id, invoice: inv.id, amount, currency: 'usd', description: label });
  if (!givenNumber) await recordInvoiceNumber(deal.id, number).catch(() => {});
  return { id: inv.id, amount: amount / 100, account: acct.account, number };
}

// Called when Harsh approves the invoice email: finalize it in Stripe and hand back the pay link and PDF
export async function finalizeForSend(creator, invoiceId) {
  const acct = await creatorStripe(creator);
  if (!acct) throw new Error(`${creator}'s Stripe is not connected any more`);
  let inv = await stripe(acct.key, 'GET', `/invoices/${invoiceId}`);
  // Drafts raised before the creator's details were on file get them now, so the PDF always carries them as text
  if (inv.status === 'draft') {
    try {
      const dealId = inv.metadata?.noocap_deal;
      const page = dealId ? await notion('GET', `/pages/${dealId}`) : null;
      const text = await invoiceText({ creator }, { withPayment: inv.metadata?.pdf_platform === '1' });
      // also clears details an older draft printed that aren't verified any more
      if ((inv.footer || '') !== text) inv = await stripe(acct.key, 'POST', `/invoices/${invoiceId}`, { footer: text.slice(0, 4900) || CLEAR });
    } catch (e) { console.error('invoice footer', e.message); }
    inv = await stripe(acct.key, 'POST', `/invoices/${invoiceId}/finalize`, { auto_advance: 'false' });
  }
  if (inv.status === 'void' || inv.status === 'uncollectible') throw new Error(`That Stripe invoice is ${inv.status}`);
  let pdf = null;
  try {
    if (inv.invoice_pdf) {
      const r = await fetch(inv.invoice_pdf);
      if (r.ok) pdf = { filename: `Invoice ${inv.number || inv.id}.pdf`, mimeType: 'application/pdf', data: Buffer.from(await r.arrayBuffer()).toString('base64') };
    }
  } catch { /* the pay link is enough */ }
  return { link: inv.hosted_invoice_url, number: inv.number, amount: inv.amount_due / 100, pdf };
}
// After the email went out: mark that part sent on the deal
export async function markPartSent(dealId, invoiceId) {
  const page = await notion('GET', `/pages/${dealId}`);
  const list = readInvoices(plain(page.properties?.['Stripe Invoices']));
  for (const x of list) if (x.id === invoiceId) x.status = 'sent';
  await setDeal(dealId, { 'Stripe Invoices': { rich_text: rt(writeInvoices(list)) } });
  return list.find((x) => x.id === invoiceId)?.part || 'final';
}

// ---------- pay links for invoices sent by hand ----------
// Harsh ticks "Pay Link Requested" on a deal when he sends the invoice PDF himself. The PM then creates the invoice in
// the creator's Stripe and FINALIZES it without emailing anyone, so it has a pay link (and a QR code can point at it).
// The link goes in "Pay Link" and on Discord, and the invoice is tracked like any other: when the brand pays, the deal
// is marked Paid on its own.
export async function makePayLinks({ say } = {}) {
  const made = [];
  if (!process.env.PAYMENT_KEYS_SECRET) return made;
  const rows = await queryAll(DS.deals, { property: 'Pay Link Requested', checkbox: { equals: true } }, { useCache: false }).catch(() => []);
  for (const p of rows) {
    const g = (n) => plain(p.properties?.[n]);
    const deal = { id: p.id, brand: g('Brand Name'), creator: g('Creator'), brandEmail: g('Brand Email'), billing: g('Billing Details'), finalRate: g('Final Rate USD'), deliverables: g('Deliverables') };
    const done = (props) => setDeal(p.id, { 'Pay Link Requested': { checkbox: false }, ...props });
    if (g('Pay Link')) { await done({}); continue; }
    try {
      const amount = Number(g('Invoice Amount') || deal.finalRate);
      if (!(amount > 0)) throw new Error('no amount on the deal (Final Rate USD or Invoice Amount)');
      // An invoice already sent by hand keeps its number and due date, so the PDF and the Stripe pay page match
      const existing = String(g('Invoice Number') || '').split(',').map((x) => x.trim()).filter(Boolean).pop();
      const due = g('Invoice Due Date');
      const dueDays = due ? Math.max(1, Math.round((Date.parse(String(due).slice(0, 10)) - Date.now()) / 864e5)) : 0;
      const inv = await createStripeInvoice(deal, 'extra', 100, { amountUsd: amount, billing: readBilling(deal.billing) || undefined, number: existing || undefined, dueDays });
      const fin = await finalizeForSend(deal.creator, inv.id);
      const list = readInvoices(g('Stripe Invoices'));
      list.push({ part: 'extra', id: inv.id, status: 'sent', amount: inv.amount });
      await done({ 'Pay Link': { url: fin.link }, 'Stripe Invoices': { rich_text: rt(writeInvoices(list)) }, 'Invoice Amount': { number: inv.amount } });
      made.push(`${deal.brand} × ${deal.creator} $${inv.amount}`);
      if (say) await say(`🔗 **Pay link ready: ${deal.brand} × ${deal.creator}** · $${inv.amount} in ${deal.creator}'s Stripe (invoice ${fin.number || inv.id}, not emailed)\n${fin.link}`).catch(() => {});
    } catch (e) {
      await done({ 'Next Action': { rich_text: rt(`Pay link failed: ${String(e.message || e).slice(0, 160)}`) } }).catch(() => {});
      if (say) await say(`⚠️ **Couldn't make the pay link for ${deal.brand} × ${deal.creator}**: ${String(e.message || e).slice(0, 200)}`).catch(() => {});
    }
  }
  return made;
}

// ---------- the heartbeat step ----------
// draft(kind, deal, { why, facts, extra }) is the heartbeat's draft helper; say(text) posts to Discord
// Invoices raised by hand or as a pay link (part "extra") that add up to the agreed fee cover the whole deal
// Pure. Only part of the fee is due now (2 of 3 videos live, the brand asked for $2,000 of $3,000): an Invoice Amount
// set on the deal below the fee, with nothing invoiced yet, is what the single full-fee invoice bills (Harsh, Dec 7:
// CapCut x Lindsay was auto-drafted at $3,000 an hour after the Invoice Amount was set to $2,000). Else undefined.
export function partialAmount(deal, list, p) {
  const due = Number(deal?.invoiceAmount) || 0, rate = Number(deal?.finalRate) || 0;
  if (!(due > 0) || !(rate > 0) || due >= rate || (list || []).length || Number(p?.pct) !== 100) return undefined;
  return due;
}

export function coveredByExtra(list, finalRate) {
  const rate = Number(finalRate) || 0;
  const extra = list.filter((i) => i.part === 'extra' && i.status !== 'void').reduce((a, i) => a + (Number(i.amount) || 0), 0);
  return rate > 0 && extra >= rate - 1;
}

// A hand-raised invoice ("extra") that covers only part of the fee means Harsh is billing in pieces: the rest is his to
// raise when it is due, never an automatic full-fee final (CapCut x Chris, Nov 30: INV-010 for $3,000 was voided and
// INV-011 for $2,000 covered the first 2 of 3 videos, then the heartbeat drafted a new $3,000 final, INV-012, at 20:27
// UTC for a third video not even filmed; the second reader caught its email). Pure.
// Do the paid invoices settle the deal? Every listed invoice paid, a final or hand-raised (extra) one among them, and
// no hand-raised part that covers only part of the fee. System check Dec 19 (CapCut x Lindsay): INV-012 for $2,000 (videos
// 1-2 of a $3,000 deal) was paid in Stripe and the deal went to Paid with "collect the NOOCAP cut" while video 3 was still
// with the brand and its $1,000 still owed, so nothing would ever raise or chase it.
export function invoicesSettleDeal(list = [], finalRate) {
  return list.every((i) => i.status === 'paid') && list.some((i) => i.part === 'final' || i.part === 'extra')
    && !partlyByExtra(list, finalRate);
}

export function partlyByExtra(list, finalRate) {
  const rate = Number(finalRate) || 0;
  const extra = list.filter((i) => i.part === 'extra' && i.status !== 'void').reduce((a, i) => a + (Number(i.amount) || 0), 0);
  return extra > 0 && !(rate > 0 && extra >= rate - 1);
}

// Rejecting an invoice email in Approvals throws the Stripe draft away too, so the PM doesn't draft its email again:
// the draft invoice is deleted in the creator's Stripe (only drafts can be), taken off the deal and its number freed
export async function discardDraftInvoice(dealId, ref) {
  const [, invId] = String(ref || '').split('|').map((x) => x.trim());
  if (!dealId || !invId) return false;
  const page = await notion('GET', `/pages/${dealId}`);
  const list = readInvoices(plain(page.properties?.['Stripe Invoices']));
  const row = list.find((i) => i.id === invId);
  if (!row || row.status !== 'draft') return false;
  const creator = plain(page.properties?.Creator);
  let number = '';
  try {
    const acct = await creatorStripe(creator);
    if (acct) {
      const inv = await stripe(acct.key, 'GET', `/invoices/${invId}`);
      number = inv.number || '';
      if (inv.status === 'draft') await stripe(acct.key, 'DELETE', `/invoices/${invId}`);
    }
  } catch { /* still take it off the deal */ }
  const nums = String(plain(page.properties?.['Invoice Number']) || '').split(',').map((x) => x.trim()).filter((x) => x && x !== number);
  await setDeal(dealId, { 'Stripe Invoices': { rich_text: rt(writeInvoices(list.filter((i) => i.id !== invId))) }, ...(number ? { 'Invoice Number': { rich_text: rt(nums.join(', ')) } } : {}) });
  return true;
}

export const NO_STRIPE = String(process.env.NO_STRIPE_CREATORS || 'Brad').toLowerCase().split(',').map((x) => x.trim()).filter(Boolean);

// Which deals the invoicing step looks at first: a brand that asked for the invoice, then deals with an invoice out
// (payments to notice), then the rest. Pure.
// Deals that need something sent (invoice asked for, or approved/posted with no company details or invoice yet) go first;
// payment checks on sent invoices are slow Stripe calls, so they come after. The step runs out of time at the end of the
// list, and Dreamina x Chris sat last: approved, then posted, and no billing request went out (Harsh, Nov 18)
const openDeal = (d) => !['Paid', 'Lost'].includes(d.stage);
// A reminder that is due counts too (Harsh, Nov 24: "why do I have to remind you again and again"): the ask repeats
// every 3 days until the details arrive, so a due reminder gets the same head of the queue as a first ask
export const BILLING_GAP_DAYS = 3;
// A fee the brand set up itself through an affiliate network (Awin, Impact...) needs no invoice and no billing ask
// (ZenBusiness x Lindsay BD-48, Nov 24-25: Ronnie scheduled the fee in Awin on Jul 2, yet Natalie was asked for company
// billing details and the due watch listed the deal as unbilled). The deal says so in Billing Details, Notes or the Deal
// Memory ("Paid through Awin", "Pays through Awin"). Only affiliate networks that pay out on their own: Gusto stays out
// (Harsh, Nov 24: Polar is still asked) and so do Faved and creator.co, which collect our invoice on the platform. Pure.
// Upfluence Pay counts too: the brand pays the creator through its own portal, and the payment request arrives as an
// automated email to claim (Upfluence x Duncan, Dec 17 night check: Upfluence said twice "no invoice is needed, payment
// goes through Upfluence Pay", the memory read "Payment terms: via Upfluence Pay", yet when the $4,000 payment request
// came from publishr@upfluence.co the billing ask went to that notification address on its own).
export function paidThroughPlatform(text) {
  const m = String(text || '').match(/\b(?:pa(?:id|ys)|payments?(?:\s+terms)?:?(?:\s+goes)?)\s+(?:through|via)\s+(?:the\s+)?(awin|impact(?:\.com)?|partnerstack|shareasale|rakuten|cj\s+affiliate|upfluence(?:\s+pay)?)\b/i);
  return m ? m[1].replace(/^\w/, (c) => c.toUpperCase()) : null;
}
// An automated notification sender is never a brand contact to ask for billing details (publishr@upfluence.co sends the
// Upfluence payment request; rule 99). Pure.
export const AUTOMATED_SENDER = /^(?:no-?reply|noreply|donotreply|do-not-reply|notifications?|notify|alerts?|mailer-daemon|publishr)(?:\+[^@]*)?@/i;
export const dealPaidThroughPlatform = (d) => paidThroughPlatform(d?.billing) || paidThroughPlatform(d?.notes) || paidThroughPlatform(d?.memory);
// Faved and creator.co take our invoice as an upload on their deal page, made with invoicePdfForPlatform. The PM never
// emails them an invoice or a billing ask (Weglot x Lindsay, Dec 3: once billing was on the deal, the heartbeat raised a
// second Stripe invoice and drafted an invoice email to creators@faved.com while the platform PDF was being made). Pure.
export const collectsOnPlatform = (d) => /@(faved\.com|creator\.co)\b/i.test(String(d?.brandEmail || '')) || /\b(booked|collected|invoiced?)\s+(through|via|on)\s+(faved|creator\.co)\b/i.test(`${d?.notes || ''} ${d?.deliverables || ''}`);
export const needsBillingAsk = (d) => openDeal(d) && !d.paused && !dealPaidThroughPlatform(d) && !collectsOnPlatform(d) && ['Approved', 'Posted'].includes(d.stage) && !readBilling(d.billing) && (!d.billingRequested || daysSince(d.billingRequested) >= BILLING_GAP_DAYS) && !/(^|\n)(final|extra) \|/.test(d.stripeInvoices || '');
// The brand answered our billing ask by pointing somewhere else: "the billing details are in the signed contract", "fill
// in the attached W-9 / vendor form", "already provided". The deal memory's BILLING line records it while Billing Details
// stays empty, so the 3-day reminder asked again for details the brand had already given (CapCut x Lindsay, Dec 3: Sophie
// pointed to the contract and a W-9 on Dec 1; rule 89 makes the invoice and W-9 Harsh's). Pure.
export function billingPointedElsewhere(memory) {
  const line = String(memory || '').replace(/<br\s*\/?>/gi, '\n').split(/\n/).find((l) => /^\s*BILLING:/i.test(l)) || '';
  if (!line) return false;
  return /\b(in|on|from|per)\s+(the\s+)?(signed\s+|executed\s+|attached\s+)?(contract|agreement)\b/i.test(line)
    || /\b(W-?9|W-?8(BEN(-E)?)?|vendor\s+(form|registration|onboarding)|supplier\s+form|tax\s+form)\b/i.test(line)
    || /\b(already|previously)\s+(provided|shared|sent|given|supplied)\b/i.test(line);
}
export function invoiceOrder(deals) {
  // A next-video invoice ready to send goes first of all: with dozens of deals ticked Invoice Requested the step ran out of
  // time before reaching SpeakOn x Chris (Dec 23, four runs in a row)
  const rank = (d) => (nextVideoDue(d, readInvoices(d.stripeInvoices)) || autoSendDue(d, readInvoices(d.stripeInvoices)) ? -1 : d.invoiceRequested && openDeal(d) ? 0 : needsBillingAsk(d) ? 1 : d.stripeInvoices ? 2 : 3);
  return [...deals].sort((a, b) => rank(a) - rank(b));
}

// The Stripe drafts that should have an invoice email now. Pure. A draft for a share that is not due yet (the final
// 50% before the video is live) gets none: Manyfast x Chris, Nov 19, the final draft made on Nov 17 outlived its
// rejected email and step 3 wrote a new final-invoice email at 00:17 UTC while the video was still in changes (bug hunter).
// A hand pay link ("extra") is always Harsh's own and keeps its email.
// The final invoice's email waits for every platform the deal names, like the auto-send does (rule 121). KooKo AI x
// Valeri, Dec 24: platformChecks (c336d1f) only held the auto-send, so step 3 still put an invoice email in Approvals at
// 02:57 UTC and again at 09:18 UTC with the Instagram and Facebook posts missing (the brand had asked for the repost);
// the morning and afternoon system checks both rejected it.
export function draftsToEmail(deal, list = []) {
  const linksMissing = platformChecks(deal).some((c) => !c.ok);
  return list.filter((i) => i.status === 'draft' && (i.part === 'extra' || (!partlyByExtra(list, deal.finalRate) && partDue(deal, i.part, deal.paymentTerms) && !(i.part === 'final' && linksMissing))));
}

// Billing details the same brand contact already gave on another deal (Luma AI x Lindsay #2, Dec 22: NJ Agency's details
// were on the November deal, and the PM drafted "could you send your billing details" to Upendra again). Pure.
export function siblingBilling(deal, deals = []) {
  if (readBilling(deal.billing) || !deal.brandEmail) return null;
  const key = (e) => String(e || '').toLowerCase().trim();
  const other = deals.filter((d) => d.id !== deal.id && key(d.brandEmail) === key(deal.brandEmail) && readBilling(d.billing))
    .sort((a, b) => String(readBilling(b.billing).at || '').localeCompare(String(readBilling(a.billing).at || '')))[0];
  return other ? other.billing : null;
}

export async function runInvoicing(deals, { draft, say, late = () => false, hardLate = () => false }) {
  const out = { asked: [], drafted: [], paid: [], waiting: [] };
  if (!process.env.PAYMENT_KEYS_SECRET) return out;
  for (const d of deals) {
    const b = siblingBilling(d, deals);
    if (b) { d.billing = b; await setDeal(d.id, { 'Billing Details': { rich_text: rt(b) } }).catch(() => {}); }
  }
  let overtime = 0;
  for (const deal of deals) {
    // One deal's error (a Gemini quota error writing Polar x Valeri's billing ask, Nov 24) failed the whole step and
    // every deal after it waited; now it is noted and the next deal goes on
    try {
    // A billing-details ask is one short email: up to 2 still go out after the time is up, so a deal that just got
    // approved or posted isn't pushed to the next run again and again (Dreamina x Chris, Nov 18: three runs in a row
    // ran out of time before reaching it)
    // Bug hunter Dec 16: once the tick is near its 250 s hard stop (hardLate), even those two wait for the next run
    // A next-video invoice ready to send counts like a billing ask: it still goes once the time is up (SpeakOn x Chris, Dec
    // 23: the step started late on every run and skipped it)
    if (late() && (hardLate() || !((needsBillingAsk(deal) || nextVideoDue(deal, readInvoices(deal.stripeInvoices)) || autoSendDue(deal, readInvoices(deal.stripeInvoices))) && overtime++ < 2))) { if (!out.waiting.includes('out of time: the rest wait for the next run')) out.waiting.push('out of time: the rest wait for the next run'); continue; }
    // No fee on a deal that is posted or whose brand asked for the invoice: read it from the signed contract (or the
    // agreed rate in the deal's memory) instead of parking it on "add the fee" (Luma x Chris, Nov 23: the signed NJ Agency
    // agreement said $1,300, the deal had no fee, and the invoice NJ Agency asked for was never raised)
    if (!Number(deal.finalRate) && !deal.paused && deal.channel !== 'WhatsApp' && (deal.stage === 'Posted' || deal.invoiceRequested) && !['Lost', 'Paid'].includes(deal.stage)) {
      const found = await findDealFee(deal).catch(() => null);
      if (found?.amount) {
        deal.finalRate = found.amount;
        await setDeal(deal.id, { 'Final Rate USD': { number: found.amount } }).catch(() => {});
        await say(`💵 **${deal.brand} × ${deal.creator}**: the deal had no fee, so I set it to $${found.amount} from ${found.from}. Change Final Rate on the deal if that's wrong. ${deal.url || ''}`).catch(() => {});
      }
    }
    // The brand asked for the invoice but it can't be raised on its own: say exactly what's missing, once
    if (deal.invoiceRequested && !deal.paused && deal.channel !== 'WhatsApp' && !['Lost', 'Paid', 'Invoiced'].includes(deal.stage)) {
      // Creators who invoice outside Stripe (Brad) are never flagged for a missing Stripe account: Harsh handles theirs by hand
      if (NO_STRIPE.includes(String(deal.creator || '').toLowerCase())) continue;
      const missing = [!Number(deal.finalRate) && 'the fee (Final Rate USD)', !deal.brandEmail && 'the brand email', !(await creatorStripe(deal.creator).catch(() => null)) && `${deal.creator}'s Stripe account`].filter(Boolean);
      const na = missing.length ? `Brand asked for the invoice: add ${missing.join(' and ')} on this deal and the PM raises it` : '';
      if (na && deal.nextAction !== na) {
        await setDeal(deal.id, { 'Next Action': { rich_text: rt(na) } }).catch(() => {});
        await say(`🧾 **${deal.brand} × ${deal.creator} asked for the invoice**, but I can't raise it yet: add ${missing.join(' and ')} on the deal and it goes out. ${deal.url || ''}`).catch(() => {});
        out.waiting.push(`${deal.brand} × ${deal.creator}: invoice requested, missing ${missing.join(', ')}`);
      }
    }
    if (deal.paused || deal.channel === 'WhatsApp' || !Number(deal.finalRate) || ['Lost', 'Paid'].includes(deal.stage)) continue;
    const list = readInvoices(deal.stripeInvoices);
    // 1. Payments: check sent invoices in Stripe
    for (const x of list.filter((i) => i.status === 'sent')) {
      try {
        const acct = await creatorStripe(deal.creator);
        if (!acct) continue;
        const inv = await stripe(acct.key, 'GET', `/invoices/${x.id}`);
        if (inv.status !== 'paid') continue;
        x.status = 'paid';
        const allPaid = invoicesSettleDeal(list, deal.finalRate);
        const props = { 'Stripe Invoices': { rich_text: rt(writeInvoices(list)) } };
        const cut = allPaid ? await creatorCut(deal.creator, deal) : 0;
        if (allPaid) Object.assign(props, { 'Deal Stage': { select: { name: 'Paid' } }, 'Paid Date': { date: { start: todayIST() } }, 'Next Action': { rich_text: rt(`Paid in full through Stripe. ${paidNextAction(cut)}`) } });
        else if (partlyByExtra(list, deal.finalRate)) props['Next Action'] = { rich_text: rt(`$${paidCents(inv) / 100} part payment received through Stripe; the rest of the $${Number(deal.finalRate)} fee is still owed`) };
        else props['Next Action'] = { rich_text: rt(`${x.part === 'upfront' ? 'Upfront' : 'Final'} payment received through Stripe`) };
        await setDeal(deal.id, props);
        out.paid.push(`${deal.brand} × ${deal.creator} (${x.part}, $${paidCents(inv) / 100})`);
        // The Revenue sheet is ticked too, so the money shows as Paid on the dashboard (Manyfast x Duncan, Nov 19: paid in
        // Stripe on Nov 18, deal marked Paid, but the Revenue row still sat under Awaiting payment)
        if (allPaid) { try { const { markRevenuePaid } = await import('./inbox.js'); await markRevenuePaid(deal, { amount: list.filter((i) => i.status === 'paid').reduce((a, i) => a + (Number(i.amount) || 0), 0) || paidCents(inv) / 100, currency: 'usd', paid_date: todayIST() }); } catch (e) { console.error('revenue mark after Stripe paid', e.message); } }
        // A ready-to-forward note for the creator on WhatsApp (Harsh, Nov 19: "so I can give the confirmation to my client")
        try { const W = await import('./whatsapp.js'); await W.sendContract({ text: paidForwardText(deal, inv, x.part), label: 'payment' }); } catch (e) { console.error('payment WhatsApp', e.message); }
        // Every payment that lands in Stripe gets the fixed "thanks, we've received the payment" email to the brand, in
        // its thread, whether or not they wrote about it (Harsh, Dec 9: "whenever we receive the payment of any brand deal,
        // mail them that thanks, we have received the payment"). Before, it only went when the brand had said it paid, so
        // Emergent x Chris got nothing. A "send us the proof" ask still waiting in Approvals is dropped (Harsh, Nov 19).
        // The template sends one thank-you per thread per round, so the brand's own "we paid" email later gets no second copy.
        try {
          const { paymentThanks } = await import('./inbox.js');
          const { pendingDraft } = await import('./outbox.js');
          const ask = await pendingDraft(deal.id, 'Reply').catch(() => null);
          if (ask && /payment proof|no receipt/i.test(plain(ask.properties?.Why) || '')) await notion('PATCH', `/pages/${ask.id}`, { properties: { Status: { select: { name: 'Rejected' } } } }).catch(() => {});
          console.log('payment thanks', await paymentThanks(deal));
        } catch (e) { console.error('payment thanks', e.message); }
        await say(`💸 **Paid: ${deal.brand} × ${deal.creator}** · $${paidCents(inv) / 100} (${x.part}) through ${deal.creator}'s Stripe${allPaid ? (cut > 0 ? `. Deal marked Paid, collect the NOOCAP cut (${cut}%).` : '. Deal marked Paid. No NOOCAP cut for this creator.') : ''}`).catch(() => {});
      } catch { /* try again next tick */ }
    }
    // Platform deals: payments are still checked above, but invoices are only the platform PDF Harsh asks for
    if (collectsOnPlatform(deal)) continue;
    // 2. Parts that are due and not raised yet
    // A hand-sent invoice with a pay link ("extra") that covers the whole fee means nothing else is due
    // ...and one that covers only part of it leaves the rest to Harsh (partlyByExtra, CapCut x Chris Nov 30)
    if (partlyByExtra(list, deal.finalRate)) out.waiting.push(`${deal.brand} × ${deal.creator}: billed in parts by hand, the rest of the fee is raised by hand`);
    const due = coveredByExtra(list, deal.finalRate) || partlyByExtra(list, deal.finalRate) ? [] : invoiceParts(deal.paymentTerms).filter((p) => partDue(deal, p.part, deal.paymentTerms) && !list.some((i) => i.part === p.part));
    const waitingDraft = list.some((i) => i.status === 'draft');
    // The brand approved the video and it isn't live yet: ask for the company details now, so the invoice can go out
    // together with the live link instead of a second round-trip after posting (Harsh, Nov 18: Dreamina x Chris, Jenny
    // said "please publish" and nobody asked for billing details)
    if (!due.length && !waitingDraft && earlyBillingAsk(deal, list)) {
      // Only the reminder waits: the first ask IS the answer to their approval email (billing_on_approval, Harsh Nov 18)
      if (deal.billingRequested && brandWroteLast(deal)) { out.waiting.push(`${deal.brand} × ${deal.creator}: the brand wrote last, its email is answered before any billing reminder`); continue; }
      if (billingPointedElsewhere(deal.memory)) { out.waiting.push(`${deal.brand} × ${deal.creator}: the brand says its billing details are in the contract or a form, raise the invoice by hand`); continue; }
      const asked = deal.billingRequested && daysSince(deal.billingRequested) < 3;
      if (!asked && !NO_STRIPE.includes(String(deal.creator || '').toLowerCase()) && (await creatorStripe(deal.creator).catch(() => null))) {
        // Harsh, Nov 18: this one goes out on its own, as the fixed "billing_on_approval" reply, no approval needed
        let ok = false;
        try {
          const R = await import('./replytemplates.js');
          // The first ask is the approval email; after that it's a plain reminder, not "thanks for approving" again
          const r = billingAskIsPlain(deal) ? await sendBillingAsk(deal) : await R.sendTemplateToDeal(deal.id, 'billing_on_approval');
          ok = r.sent || /already went/.test(r.why || '');
          if (!ok) out.waiting.push(`${deal.brand} × ${deal.creator}: billing ask on approval not sent (${r.why})`);
        } catch (e) { out.waiting.push(`${deal.brand} × ${deal.creator}: billing ask on approval failed (${String(e.message).slice(0, 100)})`); }
        if (ok) { await setDeal(deal.id, { 'Billing Request Sent': { date: { start: todayIST() } }, 'Billing Reminders Sent': { number: (deal.billingReminders || 0) + 1 } }); out.asked.push(`${deal.brand} × ${deal.creator} (video approved, sent)`); }
      }
      continue;
    }
    // The next video of a multi-video deal: the first invoice is paid, the fee covers more videos, the brand (or Harsh)
    // asked for the invoice and the deal is posted again. What is still owed goes out on its own (SpeakOn x Chris, Dec 23:
    // 2 videos at $950, the first paid, and the second video's invoice was never raised because a paid final part
    // looked like the whole deal)
    if (!due.length && !waitingDraft && nextVideoDue(deal, list)) {
      try {
        const r = await raiseAndSend(deal.id, { mode: 'link', auto: true });
        if (r?.sent) { out.sent = out.sent || []; out.sent.push(`${deal.brand} × ${deal.creator} (next video)`); await say(`🧾 **Invoice sent: ${deal.brand} × ${deal.creator}** for the next video ($${dueNow(deal).amount || ''}), to ${r.to}.`).catch(() => {}); }
      } catch (e) {
        const na = stamp(`Next video's invoice didn't go on its own: ${String(e.message || e).slice(0, 200)}`);
        if (deal.nextAction !== na) { await setDeal(deal.id, { 'Next Action': { rich_text: rt(na) } }).catch(() => {}); await say(`🧾 **${deal.brand} × ${deal.creator}**: ${na}. ${deal.url || ''}`).catch(() => {}); }
      }
      continue;
    }
    if (!due.length && !waitingDraft) continue;
    // A deal already invoiced by hand (creator's own invoice) is left alone
    if (due.length && deal.invoiceSent && !list.length && !(due[0].part === 'final' && invoiceParts(deal.paymentTerms).length > 1)) {
      // ...but a posted video whose brand has sent its company details is waiting on the rest of the fee: say so once
      // instead of skipping in silence (Gamut x Lindsay, Nov 18: upfront invoiced by hand, no Payment Terms, so the
      // second invoice Iddo asked for was never raised and nobody was told)
      const na = `Upfront was invoiced by hand: raise the rest of the fee for ${deal.brand} (posted, billing details in) from the Invoices page`;
      if (deal.stage === 'Posted' && readBilling(deal.billing) && deal.nextAction !== na) {
        await setDeal(deal.id, { 'Next Action': { rich_text: rt(na) } }).catch(() => {});
        await say(`🧾 **${deal.brand} × ${deal.creator}**: the video is posted and the brand sent its company details, but the first invoice was sent by hand and the deal has no Payment Terms, so I won't guess the second one. Raise it from the Invoices page (or tell me the amount). ${deal.url || ''}`).catch(() => {});
        out.waiting.push(`${deal.brand} × ${deal.creator}: hand-invoiced upfront, rest of the fee needs Harsh`);
      }
      continue;
    }
    if (!deal.brandEmail) continue;
    const bill = readBilling(deal.billing);
    // Nothing is asked of the brand until the creator's Stripe is connected: there would be no account to invoice from
    if (due.length && !list.length && !(await creatorStripe(deal.creator).catch(() => null))) { out.waiting.push(`${deal.brand} × ${deal.creator}: Stripe not connected`); continue; }
    if (!bill && due.length && dealPaidThroughPlatform(deal)) { out.waiting.push(`${deal.brand} × ${deal.creator}: paid through ${dealPaidThroughPlatform(deal)}, no invoice`); continue; }
    if (!bill && due.length && billingPointedElsewhere(deal.memory)) { out.waiting.push(`${deal.brand} × ${deal.creator}: the brand says its billing details are in the contract or a form, raise the invoice by hand`); continue; }
    if (!bill && due.length && deal.billingRequested && brandWroteLast(deal)) { out.waiting.push(`${deal.brand} × ${deal.creator}: the brand wrote last, its email is answered before any billing reminder`); continue; }
    if (!bill && due.length) {
      // Ask for the company details, then remind every 3 days until they arrive, with no cap (Harsh, Nov 24: "why do I
      // have to remind you again and again". Dreamina x Chris and Polar x Valeri stopped at 3 asks and sat posted with
      // no billing details and no invoice)
      const asked = deal.billingRequested && daysSince(deal.billingRequested) < BILLING_GAP_DAYS;
      if (asked) continue;
      // The video is confirmed live (its links are on the deal or went to the brand): the ask goes out on its own, in
      // fixed wording, like billing_on_approval. Without live links it still waits in Approvals, because a deal can sit
      // at Posted by mistake (Manus x Chris, Polar x Valeri, Nov 24)
      if (due[0].part !== 'upfront' && (/https?:\/\//.test(deal.postedLinks || '') || deal.linksSent) && deal.threadId) {
        const r = await sendBillingAsk(deal).catch((e) => ({ sent: false, why: String(e.message || e).slice(0, 120) }));
        if (r.sent) { await setDeal(deal.id, { 'Billing Request Sent': { date: { start: todayIST() } }, 'Billing Reminders Sent': { number: (deal.billingReminders || 0) + 1 } }); out.asked.push(`${deal.brand} × ${deal.creator} (posted, sent${deal.billingRequested ? ', reminder' : ''})`); continue; }
        if (r.waiting) continue;
        out.waiting.push(`${deal.brand} × ${deal.creator}: billing ask not sent on its own (${r.why}), drafted for Approvals`);
      }
      // Fixed wording here too, waiting in Approvals: an AI-written ask failed on a Gemini quota error (Polar x Valeri, Nov 24)
      const held = await sendBillingAsk(deal, { auto: false });
      const ok = held.drafted;
      if (!ok && !held.waiting) out.waiting.push(`${deal.brand} × ${deal.creator}: billing ask not drafted (${held.why})`);
      if (ok) { await setDeal(deal.id, { 'Billing Request Sent': { date: { start: todayIST() } }, 'Billing Reminders Sent': { number: (deal.billingReminders || 0) + 1 } }); out.asked.push(`${deal.brand} × ${deal.creator}`); }
      continue;
    }
    if (!bill) continue;
    const acct = await creatorStripe(deal.creator).catch(() => null);
    if (!acct) {
      if (!/Connect .* Stripe/.test(deal.nextAction || '')) {
        await setDeal(deal.id, { 'Next Action': { rich_text: rt(`Connect ${deal.creator}'s Stripe so the PM can raise the invoice`) } });
        await say(`🧾 **${deal.brand} × ${deal.creator}**: the brand's billing details are in, but ${deal.creator}'s Stripe isn't connected, so I can't raise the invoice. Send ${deal.creator} their connect link.`).catch(() => {});
      }
      out.waiting.push(`${deal.brand} × ${deal.creator}: Stripe not connected`);
      continue;
    }
    // The final invoice goes with the live link (Gamut x Lindsay, Nov 18: "send the invoice together with the live
    // link"): take it from the video card (YT/IG/TikTok Link), else wait and tell Harsh once where to add it
    if (!waitingDraft && due[0]?.part === 'final' && !/https?:\/\//.test(deal.postedLinks || '')) {
      const links = deal.linkedVideo ? await cardLinks(deal.linkedVideo).catch(() => '') : '';
      if (links) { await setDeal(deal.id, { 'Posted Links': { rich_text: rt(links.slice(0, 1900)) } }).catch(() => {}); deal.postedLinks = links; }
      else {
        const na = `Add the live link (YT Link / IG Link) on the ${deal.brand} video card: the final invoice goes out with it`;
        if (deal.nextAction !== na) { await setDeal(deal.id, { 'Next Action': { rich_text: rt(na) } }).catch(() => {}); await say(`🔗 **${deal.brand} × ${deal.creator}**: the final invoice is ready to raise, but there's no live link on the video card. Paste it in YT Link (or IG Link) on the card and the invoice goes to Approvals with it. ${deal.linkedVideo || deal.url || ''}`).catch(() => {}); }
        out.waiting.push(`${deal.brand} × ${deal.creator}: final invoice waiting for the live link`);
        continue;
      }
    }
    for (const p of due.filter(() => !waitingDraft).slice(0, 1)) {
      try {
        const inv = await createStripeInvoice(deal, p.part, p.pct, { dueDays: dueDaysFor(deal), amountUsd: partialAmount(deal, list, p) });
        list.push({ part: p.part, id: inv.id, status: 'draft', amount: inv.amount });
        await setDeal(deal.id, { 'Stripe Invoices': { rich_text: rt(writeInvoices(list)) }, 'Invoice Amount': { number: inv.amount } });
      } catch (e) { out.waiting.push(`${deal.brand} × ${deal.creator}: ${String(e.message).slice(0, 120)}`); }
    }
    // 2b. A draft made before the terms were known keeps Stripe's 3-day default: bring it in line with the contract
    const want = dueDaysFor(deal);
    if (want) for (const x of list.filter((i) => i.status === 'draft')) {
      try { const cur = await stripe(acct.key, 'GET', `/invoices/${x.id}`); if (cur.status === 'draft' && cur.days_until_due !== want) await stripe(acct.key, 'POST', `/invoices/${x.id}`, { days_until_due: want }); } catch { /* next tick */ }
    }
    // 3. Every Stripe draft whose part is due has its email in Approvals (made again if the first try didn't get one)
    for (const x of draftsToEmail(deal, list)) {
      const pct = invoiceParts(deal.paymentTerms).find((p) => p.part === x.part)?.pct || 100;
      const ok = await draft('Invoice', deal, {
        why: `Invoice for $${x.amount} (${pct < 100 ? `${x.part}, ${pct}% of $${deal.finalRate}` : 'full fee'}) is drafted in ${deal.creator}'s Stripe (${acct.account}) for ${bill.company_name}. Approving finalizes it in Stripe and sends the pay link and PDF.`,
        facts: { amount: `$${x.amount}`, part: pct < 100 ? `${x.part} payment (${pct}%)` : 'full fee', billed_to: bill.company_name, pay_link: '{{invoice_link}}', deliverables: deal.deliverables, posted_links: deal.postedLinks }, // Stripe invoices are paid through the pay link only, so no payment details block (Harsh, Nov 15)
        stripeInvoice: `${x.part}|${x.id}`,
      });
      if (ok) out.drafted.push(`${deal.brand} × ${deal.creator} $${x.amount}`);
    }
    // 4. Posted with its live link: the invoice and the link go to the brand on their own, no tap in Approvals (Harsh,
    // Dec 11: "whenever you see the tag getting changed to posted of any sponsor video, then the invoice should be sent
    // directly"). raiseAndSend runs every check and the invoice guard first; anything they stop stays in Approvals and
    // Harsh is told once what's missing.
    if (autoSendDue(deal, readInvoices(deal.stripeInvoices))) {
      try {
        const r = await raiseAndSend(deal.id, { mode: 'link', auto: true });
        if (r?.sent) { out.sent = out.sent || []; out.sent.push(`${deal.brand} × ${deal.creator}`); await say(`🧾 **Invoice sent: ${deal.brand} × ${deal.creator}** with the live link${r.attachment ? ` (${r.attachment})` : ''}, to ${r.to}. The video was posted, so it went on its own.`).catch(() => {}); }
      } catch (e) {
        const why = String(e.message || e).slice(0, 200);
        const na = stamp(`Posted, but the invoice didn't go on its own: ${why}`);
        if (deal.nextAction !== na) { await setDeal(deal.id, { 'Next Action': { rich_text: rt(na) } }).catch(() => {}); await say(`🧾 **${deal.brand} × ${deal.creator}** is posted, but the invoice didn't go on its own: ${why}. ${deal.url || ''}`).catch(() => {}); }
        out.waiting.push(`${deal.brand} × ${deal.creator}: auto-send stopped (${why})`);
      }
    }
    } catch (e) { out.waiting.push(`${deal.brand} × ${deal.creator}: ${String(e.message || e).slice(0, 120)}`); console.error('invoicing', deal.brand, e.message); }
  }
  return out;
}
export { DS, istStamp, addDays };

// ---------- for the HQ Invoices tab ----------
const STEP_TXT = { draft: 'Drafted in Stripe, waiting for your approval', sent: 'Sent to the brand, waiting for payment', paid: 'Paid' };
export async function invoicingBoard(deals) {
  const rows = await queryAll(ACCOUNTS_DS, undefined, { useCache: false }).catch(() => []);
  const accounts = rows.map((p) => ({ creator: plain(p.properties?.Creator), status: plain(p.properties?.Status) || '', account: plain(p.properties?.Account) || '', at: plain(p.properties?.['Connected At']) || null }));
  const names = [...new Set([...deals.map((d) => d.creator).filter(Boolean), ...accounts.map((a) => a.creator)])].sort();
  const creators = names.map((n) => { const a = accounts.find((x) => x.creator === n && x.status === 'Connected'); return { name: n, connected: !!a, account: a?.account || '', at: a?.at || null }; });
  const list = [];
  // Invoice emails waiting in Approvals, by deal: the Invoices page shows them and can raise + send in one click
  const drafts = new Map();
  try {
    const { OUTBOX_DS } = await import('./outbox.js');
    const r = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 50, filter: { and: [{ property: 'Kind', select: { equals: 'Invoice' } }, { property: 'Status', select: { equals: 'Draft' } }] } });
    for (const p of r.results || []) {
      const dealId = (p.properties?.Deal?.relation || [])[0]?.id;
      if (dealId) drafts.set(dealId.replace(/-/g, ''), { id: p.id, to: plain(p.properties?.To) || '', cc: plain(p.properties?.Cc) || '', subject: plain(p.properties?.Subject) || '', body: plain(p.properties?.Body) || '' });
    }
  } catch { /* the page still loads without them */ }
  const bankReady = {};
  for (const d of deals) {
    if (d.channel === 'WhatsApp' || !Number(d.finalRate) || ['Lost', 'Inbound', 'Negotiating', 'Price Agreed'].includes(d.stage)) continue;
    const terms = invoiceParts(d.paymentTerms);
    const raised = readInvoices(d.stripeInvoices);
    const bill = readBilling(d.billing);
    // Invoiced by hand with a pay link that covers the fee: show that invoice, not a part still "being created"
    const handLink = coveredByExtra(raised, d.finalRate);
    const parts = handLink ? raised.filter((x) => x.part === 'extra').map((x) => ({ part: 'extra', pct: 100, amount: x.amount, status: x.status, say: `${STEP_TXT[x.status] || x.status} (sent by hand with a Stripe pay link)` })) : terms.map((t) => {
      const r = raised.find((x) => x.part === t.part);
      const amount = r?.amount || Math.round(Number(d.finalRate) * t.pct) / 100;
      const due = partDue(d, t.part, d.paymentTerms);
      let status = r ? r.status : due ? 'due' : 'later';
      let say = r ? STEP_TXT[r.status] || r.status : !due ? (t.part === 'upfront' ? 'Due once the deal is signed' : 'Due once the video is posted') : '';
      if (!r && due) {
        if (d.invoiceSent && !raised.length && t.part === terms[0].part) { status = 'manual'; say = 'Invoiced by hand, outside Stripe'; }
        else if (!creators.find((c) => c.name === d.creator)?.connected) say = `Ready to invoice. Waiting for ${d.creator} to connect Stripe`;
        else if (!bill) say = d.billingRequested ? `Asked the brand for billing details on ${String(d.billingRequested).slice(0, 10)}` : 'Asking the brand for billing details (email in Approvals soon)';
        else if (!creators.find((c) => c.name === d.creator)?.connected) say = `Billing details in. Waiting for ${d.creator} to connect Stripe`;
        else say = 'Creating the invoice in Stripe';
      }
      return { part: t.part, pct: t.pct, amount, status, say };
    });
    if (d.stage === 'Paid' && parts.every((p) => p.status !== 'paid')) continue;
    // When the PM will create each one that hasn't started yet
    for (const p of parts) if (p.status === 'later') p.when = p.part === 'upfront' ? 'once the deal is signed' : d.deadline ? `once the video is posted (due ${String(d.deadline).slice(0, 10)})` : 'once the video is posted';
    const connected = !!creators.find((c) => c.name === d.creator)?.connected;
    if (!String(d.postedLinks || '').trim() && d.linkedVideo && parts.some((p) => p.status === 'due' || p.status === 'draft' || p.status === 'later')) d.postedLinks = await cardLinks(d.linkedVideo).catch(() => '');
    const draft = drafts.get(String(d.id).replace(/-/g, '')) || null;
    // The invoice guard: what the brand and creator actually wrote, checked before anything is raised (Nov 16)
    let guard = [];
    const live = parts.find((p) => p.status === 'draft') || parts.find((p) => p.status === 'due');
    if (live) { try { const { checkInvoice } = await import('./invoiceguard.js'); guard = (await checkInvoice(d, { amount: live.amount, pct: live.pct, body: draft?.body })).problems; } catch (e) { guard = [{ k: 'guard', ok: false, block: false, t: `Couldn't run the invoice checks (${String(e.message).slice(0, 80)})` }]; } }
    if (!(d.creator in bankReady)) { try { const { creatorPayment } = await import('./invoiceguard.js'); bankReady[d.creator] = (await creatorPayment(d.creator)).verified; } catch { bankReady[d.creator] = false; } }
    list.push({ bank_ready: bankReady[d.creator], id: d.id, brand: d.brand, creator: d.creator, url: d.url, stage: d.stage, rate: Number(d.finalRate), terms: d.paymentTerms || '', billed_to: bill?.company_name || '', connected, deadline: d.deadline || null, invoice_sent: d.invoice_sent || d.invoiceSent || null, invoice_due: d.invoiceDue || null, parts,
      billing: bill ? { company: bill.company_name || '', email: bill.email || '', address: bill.address || '', country: bill.country_code || '', tax_id: bill.tax_id || '', contact: bill.contact_name || '' } : null,
      posted_links: String(d.postedLinks || '').trim(), deliverables: d.deliverables || '', brand_email: d.brandEmail || '', draft,
      checks: [...raiseChecks(d, { bill, connected }), ...guard] });
  }
  // Every email deal, for the "New invoice" form (Harsh, Nov 25: a repeat ElevenLabs deal had no way to be invoiced from
  // the page). Billing comes from the deal, else from the same brand's latest deal that has it.
  const bKey = (x) => String(x || '').toLowerCase().replace(/[^a-z0-9]/g, '');
  const brandBill = new Map();
  for (const d of deals) { const b = readBilling(d.billing); if (b?.company_name && !brandBill.has(bKey(d.brand))) brandBill.set(bKey(d.brand), b); }
  const pick = deals.filter((d) => d.stage !== 'Lost').map((d) => {
    const b = readBilling(d.billing) || brandBill.get(bKey(d.brand)) || null;
    const inv = readInvoices(d.stripeInvoices);
    return { id: d.id, brand: d.brand, creator: d.creator, stage: d.stage || '', rate: Number(d.finalRate) || 0, email: dealEmailable(d), created: d.created || '', what: String(d.deliverables || '').replace(/\s+/g, ' ').trim().slice(0, 60), invoices: inv.map((x) => `${x.part} $${x.amount} ${x.status}`), billing_from: readBilling(d.billing) ? 'this deal' : b ? 'an earlier deal with this brand' : '',
      billing: b ? { company: b.company_name || '', email: b.email || '', address: b.address || '', country: b.country_code || '', tax_id: b.tax_id || '', contact: b.contact_name || '' } : null };
  });
  return { enabled: !!process.env.PAYMENT_KEYS_SECRET, links_enabled: !!process.env.PM_PASSWORD, creators, deals: list, pick, bank: bankReady };
}

// "New invoice" from the Invoices page (Harsh, Nov 25): any deal (a repeat campaign with a brand already invoiced
// included), any amount, billing typed or carried over from the brand's last invoice. Raised in the creator's Stripe
// and emailed in the deal's thread straight away, with the pay link or the creator's bank details. Nothing is guessed:
// the amount and the billed-to come from Harsh on the page.
export async function newInvoiceSend({ deal: dealId, amount, note, billing, mode = 'link', newDeal = null } = {}) {
  const amt = Math.round(Number(amount) * 100) / 100;
  if (!(amt > 0)) throw new Error('Type the amount in USD');
  // A brand that isn't in the pipeline yet (a deal closed on a call or WhatsApp): the deal row is made first
  if (!dealId && newDeal) dealId = (await newDealForInvoice(newDeal, amt, note)).id;
  if (!dealId) throw new Error('Pick the brand deal');
  if (billing && String(billing.company || '').trim()) await setDealBilling(dealId, billing);
  const { openDeals } = await import('./briefs.js');
  const deal = (await openDeals({ withClosed: true })).find((d) => d.id.replace(/-/g, '') === String(dealId).replace(/-/g, ''));
  if (!deal) throw new Error('deal not found');
  if (!readBilling(deal.billing)) throw new Error('Add the billing details (at least the company name) first');
  if (!(await creatorStripe(deal.creator).catch(() => null))) throw new Error(`${deal.creator}'s Stripe is not connected`);
  // No email to send it in (a WhatsApp deal, Brad, Chris and Emtech): the invoice is made and finalized in Stripe and
  // handed back as the pay link and PDF for Harsh to forward, and the deal counts it as sent
  if (!dealEmailable(deal)) return invoiceWithoutEmail(deal, amt, { note, bank: mode === 'bank' });
  const made = await raiseInvoiceNow(deal.id, amt, { notify: false, part: 'extra', forWhat: String(note || '').trim().slice(0, 300) });
  if (!made.draft) throw new Error(`The invoice was drafted in ${deal.creator}'s Stripe but its email could not be made. Send it from Approvals.`);
  if (mode === 'bank') { const fresh = (await openDeals({ withClosed: true })).find((d) => d.id === deal.id) || deal; await toBankInvoice(fresh, made.draft); }
  const { approveAndSend } = await import('./outbox.js');
  const sent = await approveAndSend(made.draft, {});
  return { ...sent, amount: made.amount, billed_to: made.billed_to, invoice: made.invoice };
}

export const dealEmailable = (d) => d.channel !== 'WhatsApp' && !!(d.threadId || d.messageRfc || d.brandEmail);

async function newDealForInvoice({ brand, creator, email } = {}, amt, note) {
  const name = String(brand || '').trim().slice(0, 200), who = String(creator || '').trim();
  if (name.length < 2) throw new Error('Type the brand name');
  if (!who) throw new Error('Pick the creator');
  const mail = String(email || '').trim();
  if (mail && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(mail)) throw new Error('That brand email looks wrong');
  const { schemaOf } = await import('./actions.js');
  const { setIf } = await import('./briefs.js');
  const schema = await schemaOf(DS.deals);
  const props = { 'Brand Name': { title: [{ type: 'text', text: { content: name } }] } };
  setIf(schema, props, 'Creator', who);
  setIf(schema, props, 'Deal Stage', 'Signed');
  setIf(schema, props, 'Deal Source', 'Manually added');
  setIf(schema, props, 'Channel', mail ? 'Email' : 'WhatsApp');
  if (mail) setIf(schema, props, 'Brand Email', mail);
  setIf(schema, props, 'Final Rate USD', amt);
  if (note) setIf(schema, props, 'Deliverables', String(note).slice(0, 300));
  setIf(schema, props, 'Notes', `Made by Harsh from the Invoices page on ${istStamp().slice(0, 10)} to raise an invoice.`);
  const page = await notion('POST', '/pages', { parent: { type: 'data_source_id', data_source_id: DS.deals }, properties: props });
  try { const { clearCache } = await import('./notion.js'); clearCache?.(); } catch { /* next read is fresh anyway */ }
  return page;
}

async function invoiceWithoutEmail(deal, amt, { note = '', bank = false } = {}) {
  const bill = readBilling(deal.billing) || { company_name: deal.brand, email: deal.brandEmail };
  if (bank) {
    const G = await import('./invoiceguard.js');
    const row = await G.verifiedRow(deal.creator);
    if (!row || row.unverified) throw new Error(`${deal.creator} has no verified bank or PayPal details. Fill ${deal.creator}'s row in Creator Payment Details and tick Verified first`);
  }
  const inv = await createStripeInvoice({ ...deal, deliverables: note || deal.deliverables }, 'extra', 100, { amountUsd: amt, billing: bill, withPayment: bank });
  const fin = await finalizeForSend(deal.creator, inv.id);
  const list = readInvoices(deal.stripeInvoices);
  list.push({ part: 'extra', id: inv.id, status: 'sent', amount: inv.amount });
  const props = { 'Stripe Invoices': { rich_text: rt(writeInvoices(list)) }, 'Invoice Amount': { number: inv.amount }, 'Invoice Number': { rich_text: rt(fin.number || '') },
    'Deal Stage': { select: { name: 'Invoiced' } }, 'Invoice Sent Date': { date: { start: todayIST() } }, 'Invoice Due Date': { date: { start: new Date(Date.now() + 14 * 864e5).toISOString().slice(0, 10) } },
    'Next Action': { rich_text: rt(`Invoice ${fin.number || ''} made on the Invoices page; Harsh forwards the pay link or PDF to the brand`) } };
  if (deal.paidDate) props['Paid Date'] = { date: null };
  await setDeal(deal.id, props);
  return { ok: true, emailed: false, amount: inv.amount, number: fin.number, link: fin.link, pdf: fin.pdf ? `data:application/pdf;base64,${fin.pdf.data}` : null, billed_to: bill?.company_name || deal.brand };
}

// Harsh types or corrects the brand's billing details on the Invoices page (Nov 16). Marked as his, so the invoice
// guard knows they came from him and not from an AI guess.
export async function setDealBilling(dealId, b = {}) {
  const id = String(dealId || '').replace(/[^0-9a-f-]/gi, '');
  if (!id) throw new Error('deal missing');
  const clean = (v, n = 300) => String(v || '').trim().slice(0, n);
  const out = { company_name: clean(b.company, 200), email: clean(b.email, 200), address: clean(b.address, 400), country_code: clean(b.country, 2).toUpperCase(), tax_id: clean(b.tax_id, 100), contact_name: clean(b.contact, 120), by: 'Harsh (Invoices page)', at: new Date().toISOString().slice(0, 10) };
  if (!out.company_name) throw new Error('Add the company name');
  if (out.email && !/^[^@\s]+@[^@\s]+\.[a-z]{2,}$/i.test(out.email)) throw new Error('That billing email looks wrong');
  for (const k of Object.keys(out)) if (!out[k]) delete out[k];
  await notion('PATCH', `/pages/${id}`, { properties: { 'Billing Details': { rich_text: [{ type: 'text', text: { content: JSON.stringify(out).slice(0, 1900) } }] } } });
  // a Stripe draft already made for this deal gets the new billed-to details too
  try { await setBillingOnDraft(id, out); } catch { /* the next raise uses them */ }
  return { ok: true, billing: out };
}

// Harsh corrects or adds the posted links from the Invoices page: saved on the deal, used in the invoice email
export async function setPostedLinks(dealId, links) {
  const val = String(links || '').split(/\s+/).filter((u) => /^https?:\/\//.test(u)).join('\n');
  const id = String(dealId || '').replace(/[^0-9a-f-]/gi, '');
  if (!id) throw new Error('deal missing');
  await notion('PATCH', `/pages/${id}`, { properties: { 'Posted Links': { rich_text: val ? [{ type: 'text', text: { content: val.slice(0, 1900) } }] : [] } } });
  return { ok: true, links: val };
}

// The posted links written on the video card itself (IG Link, YT Link, TikTok Link, Posted URL)
export async function cardLinks(url) {
  const id = (String(url).match(/([0-9a-f]{32})(?:[?#/]|$)/i) || [])[1];
  if (!id) return '';
  const page = await notion('GET', `/pages/${id}`);
  // Only real post links count: a card's "Video Link" often holds the brand's own final file on Google Drive, which is not a
  // post (Fotor x Duncan, Dec 22: Zoey's Drive file became the deal's Posted Links and a "the video is now live, here are the
  // posted links" email with only that Drive link reached Approvals; night system check, regression from 79f847b6)
  const props = Object.entries(page.properties || {}).filter(([n, p]) => p.type === 'url' && p.url && (/posted/i.test(n) || /^(ig|instagram|yt|youtube|tiktok|tt)\b/i.test(n) || /^video link$/i.test(n))).map(([, p]) => p.url).filter(isLivePostUrl);
  // Chris's board has no link columns: the auto-post writes the live links under a "Posted (…)" heading in the card
  // instead (SpeakOn AI x Chris video 2, Dec 22: live since Dec 18, links never sent, the brand chased three times)
  const body = await notion('GET', `/blocks/${id}/children?page_size=100`).then((r) => postedSectionLinks(r.results || [])).catch(() => []);
  return [...new Set([...props, ...body])].join('\n');
}

// Pure. A link to a post on a social platform, never a file share or review link (Drive, Dropbox, Frame.io, f.io, Loom).
export const isLivePostUrl = (u) => /^https?:\/\/(?:[\w-]+\.)*(?:instagram\.com|tiktok\.com|youtube\.com|youtu\.be|facebook\.com|fb\.watch|x\.com|twitter\.com|linkedin\.com|threads\.net)\//i.test(String(u || '').trim());

// Pure. Live post links written under a heading that starts "Posted" in a card's body. Stops at the next heading.
export function postedSectionLinks(blocks = []) {
  const out = [];
  let on = false;
  for (const b of blocks) {
    const rt = b[b.type]?.rich_text || [];
    const text = rt.map((t) => t.plain_text || '').join('');
    if (/^heading_/.test(b.type)) { on = /^posted\b/i.test(text.trim()); continue; }
    if (!on) continue;
    for (const t of rt) { const u = t.href || ''; if (/instagram\.com|tiktok\.com|youtu\.?be/i.test(u)) out.push(u); }
    for (const m of text.match(/https?:\/\/\S*(instagram\.com|tiktok\.com|youtube\.com|youtu\.be)\S*/gi) || []) out.push(m);
  }
  return [...new Set(out)];
}

// Pure. A posted sponsor deal with its live link and an invoice email to send goes out on its own (Harsh, Dec 11).
// Only the part after the video (final or extra), never an upfront share, and never twice.
// Pure. A posted deal whose earlier invoices are all paid, with more of the fee still to invoice and the invoice asked for
export function nextVideoDue(deal = {}, list = []) {
  if (!deal.invoiceRequested || deal.stage !== 'Posted' || deal.paused || deal.channel === 'WhatsApp') return false;
  if (!/https?:\/\//.test(deal.postedLinks || '')) return false;
  const live = list.filter((i) => i.status !== 'void');
  if (!live.length || !live.every((i) => i.status === 'paid')) return false;
  return billState(deal).fee - live.reduce((n, i) => n + (Number(i.amount) || 0), 0) >= 1;
}

export function autoSendDue(deal = {}, list = []) {
  if (deal.stage !== 'Posted' || deal.paused || deal.channel === 'WhatsApp') return false;
  if (!/https?:\/\//.test(deal.postedLinks || '')) return false;
  if (repostPending(deal)) return false; // the brand wants it posted again: the invoice carries the new links (KooKo, Dec 24)
  if (NO_STRIPE.includes(String(deal.creator || '').toLowerCase())) return false;
  // told Harsh once; tried again only once the code has changed (a fix reaches stuck deals on its own)
  if (/^Posted, but the invoice didn't go on its own/.test(deal.nextAction || '') && stampedThisBuild(deal.nextAction)) return false;
  return list.some((i) => i.status === 'draft' && ['final', 'extra'].includes(i.part));
}

// What must be true before an invoice can be raised and sent from the Invoices page (Harsh, Nov 15: "once I confirm
// the details, that it has all the details like the posted links")
// The part of the fee to invoice now. Pure. An upfront share (terms like "50% upon script approval") that is due and
// not raised yet comes first and needs no posted video (Harsh, Nov 17, Manyfast x Chris: "he's asking for 50% payment
// so we can send the Stripe link, we can't block this"); otherwise whatever is still owed on the fee.
export function dueNow(d) {
  const fee = Number(d.finalRate) || 0;
  const list = readInvoices(d.stripeInvoices);
  const up = invoiceParts(d.paymentTerms).find((p) => p.part === 'upfront' && p.pct < 100);
  if (up && fee && !list.some((i) => i.part === 'upfront') && partDue(d, 'upfront', d.paymentTerms)) return { part: 'upfront', pct: up.pct, amount: Math.round(fee * up.pct) / 100 };
  const owed = Math.round((fee - list.reduce((n, x) => n + (Number(x.amount) || 0), 0)) * 100) / 100;
  return { part: list.some((i) => i.part === 'upfront') ? 'final' : 'extra', pct: fee ? Math.round((owed / fee) * 10000) / 100 : 100, amount: owed };
}

export function raiseChecks(d, { bill, connected }) {
  const now = dueNow(d);
  // The upfront share is paid before the video exists: posting and posted links don't apply to it
  if (now.part === 'upfront') {
    return [
      { k: 'posted', ok: true, t: `Upfront ${now.pct}% ($${now.amount}) is due now (${d.paymentTerms}): no posted video needed` },
      { k: 'billing', ok: !!bill?.company_name, t: bill?.company_name ? `Billing details from the brand (${bill.company_name})` : 'No billing details from the brand yet' },
      { k: 'stripe', ok: connected, t: connected ? `${d.creator}'s Stripe connected` : `${d.creator} hasn't connected Stripe` },
      { k: 'amount', ok: Number(d.finalRate) > 0, t: Number(d.finalRate) > 0 ? `Fee $${Number(d.finalRate)}` : 'No fee on the deal' },
      { k: 'thread', ok: !!(d.threadId && d.messageRfc && d.brandEmail), t: d.threadId && d.messageRfc ? 'Replies in the brand\'s email thread' : 'No email thread on the deal' },
    ];
  }
  const posted = d.stage === 'Posted' || /^(Invoiced|Paid)$/.test(d.stage || '') || !!String(d.postedLinks || '').trim();
  return [
    { k: 'posted', ok: posted, t: posted ? 'Video posted' : 'Video not posted yet' },
    { k: 'links', ok: !!String(d.postedLinks || '').trim(), t: String(d.postedLinks || '').trim() ? 'Posted links saved' : 'No posted links on the deal yet' },
    { k: 'billing', ok: !!bill?.company_name, t: bill?.company_name ? `Billing details from the brand (${bill.company_name})` : 'No billing details from the brand yet' },
    { k: 'stripe', ok: connected, t: connected ? `${d.creator}'s Stripe connected` : `${d.creator} hasn't connected Stripe` },
    { k: 'amount', ok: Number(d.finalRate) > 0, t: Number(d.finalRate) > 0 ? `Fee $${Number(d.finalRate)}` : 'No fee on the deal' },
    { k: 'thread', ok: !!(d.threadId && d.messageRfc && d.brandEmail), t: d.threadId && d.messageRfc ? 'Replies in the brand\'s email thread' : 'No email thread on the deal' },
    ...platformChecks(d),
  ];
}

// Every platform the deliverables name needs its link before the invoice goes (Readdy x Lindsay, Nov 15: Instagram +
// YouTube Shorts were agreed, only the reel link was on the deal). "no TikTok" / "not TikTok" doesn't count as a platform.
export function platformChecks(d) {
  const del = String(d.deliverables || '').replace(/\b(no|not|without|except)\s+(on\s+)?(tiktok|youtube( shorts)?|instagram|facebook)\b/gi, '');
  const links = String(d.postedLinks || '');
  // Facebook too (KooKo AI x Valeri, Dec 24 morning check: the deal names a Facebook post and Sophia asked for the FB link,
  // but only YouTube, TikTok and Instagram were checked, so an invoice could go with the Facebook post still missing)
  const want = [['youtube', /youtube|shorts/i, /youtu/i, 'YouTube'], ['tiktok', /tiktok/i, /tiktok\.com/i, 'TikTok'], ['instagram', /instagram|\bIG\b|reel/i, /instagram\.com/i, 'Instagram'], ['facebook', /facebook|\bFB\b/i, /facebook\.com|fb\.watch/i, 'Facebook']];
  return want.filter(([, need]) => need.test(del)).map(([k, , has, name]) => ({ k: `link-${k}`, ok: has.test(links), t: has.test(links) ? `${name} link in` : `No ${name} link yet (the deal includes ${name})` }));
}

// Raise + send from the Invoices page: uses the invoice already drafted in Approvals, else drafts it in the creator's
// Stripe for what is still owed, then finalizes it in Stripe and emails the brand with the pay link and PDF.
export async function raiseAndSend(dealId, { mode = 'link', auto = false } = {}) {
  const { openDeals } = await import('./briefs.js');
  const deal = (await openDeals({ withClosed: true })).find((d) => d.id.replace(/-/g, '') === String(dealId).replace(/-/g, ''));
  if (!deal) throw new Error('deal not found');
  const bill = readBilling(deal.billing);
  const connected = !!(await creatorStripe(deal.creator).catch(() => null));
  const missing = raiseChecks(deal, { bill, connected }).filter((c) => !c.ok && c.k !== 'links');
  if (missing.length) throw new Error(`Can't raise it yet: ${missing.map((c) => c.t).join(', ')}`);
  {
    const raised = readInvoices(deal.stripeInvoices).filter((x) => x.status === 'draft');
    const now = dueNow(deal);
    const amount = raised[0]?.amount ?? now.amount;
    const pct = raised[0] ? (invoiceParts(deal.paymentTerms).find((p) => p.part === raised[0].part)?.pct || 100) : now.pct;
    const { checkInvoice, blocking } = await import('./invoiceguard.js');
    const stop = blocking((await checkInvoice(deal, { amount, pct })).problems);
    if (stop.length) throw new Error(`Not raised: ${stop.map((c) => c.t).join(' · ')}`);
  }
  const { OUTBOX_DS, approveAndSend } = await import('./outbox.js');
  const r = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 1, filter: { and: [{ property: 'Deal', relation: { contains: deal.id } }, { property: 'Kind', select: { equals: 'Invoice' } }, { property: 'Status', select: { equals: 'Draft' } }] } });
  let draftId = (r.results || [])[0]?.id;
  const stripeDraft = readInvoices(deal.stripeInvoices).find((x) => x.status === 'draft' && x.id);
  if (!draftId && stripeDraft) {
    const pctOf = invoiceParts(deal.paymentTerms).find((p) => p.part === stripeDraft.part)?.pct || 100;
    const made = await draftInvoiceEmail(deal, { id: stripeDraft.id, amount: stripeDraft.amount }, { part: stripeDraft.part, pct: pctOf, notify: false });
    draftId = made.draft;
    if (!draftId) throw new Error(`The ${stripeDraft.part} invoice is drafted in Stripe but its email could not be made. Send it from Approvals.`);
  }
  if (!draftId) {
    const now = dueNow(deal);
    if (!(now.amount > 0)) throw new Error('Nothing left to invoice on this deal');
    const made = await raiseInvoiceNow(deal.id, now.amount, { notify: false, part: now.part, pct: now.pct });
    draftId = made.draft;
    if (!draftId) throw new Error('The invoice was drafted in Stripe but its email could not be made. Send it from Approvals.');
  }
  if (mode === 'bank') await toBankInvoice(deal, draftId);
  if (auto) return sendRaisedInvoice(draftId, deal.id);
  return approveAndSend(draftId, {});
}

// The Posted auto-send (runInvoicing step 4) is the PM sending on its own, not Harsh's tap, so it goes through autoSend:
// an invoice email flagged "Needs you" (checkDraft, the second reader, a made-up amount) stays in Approvals and is never
// sent by it (rule 63). Bug hunter Dec 11: 158f0ce called approveAndSend here, which sends whatever Why says. An email
// for this Stripe invoice that already went (the deal's part was not marked sent) is marked now, not reported to Harsh
// as a failure.
export async function sendRaisedInvoice(draftId, dealId) {
  const { autoSend } = await import('./outbox.js');
  const page = await notion('GET', `/pages/${draftId}`);
  if (plain(page.properties?.Status) === 'Sent') {
    const inv = (String(plain(page.properties?.['Stripe Invoice']) || '').match(/in_[A-Za-z0-9]+/) || [])[0];
    if (inv && dealId) await markPartSent(dealId, inv).catch(() => {});
    return { sent: false, already: true };
  }
  return autoSend(draftId);
}

// The same invoice, paid by bank transfer or PayPal instead of the pay link (Harsh, Nov 16): the creator's verified
// details from Creator Payment Details are printed on the PDF and written in the email, and no pay link is added.
async function toBankInvoice(deal, draftId) {
  const G = await import('./invoiceguard.js');
  const row = await G.verifiedRow(deal.creator);
  if (!row || row.unverified) throw new Error(`${deal.creator} has no verified bank or PayPal details. Fill ${deal.creator}'s row in Creator Payment Details and tick Verified first`);
  const pick = G.pickDetails(row, 'any');
  if (!pick.details) throw new Error(`${deal.creator}'s row in Creator Payment Details has no details filled in`);
  const page = await notion('GET', `/pages/${draftId}`);
  const [part, invId] = String(plain(page.properties?.['Stripe Invoice']) || '').split('|');
  if (!invId) throw new Error('This invoice email has no Stripe invoice');
  const acct = await creatorStripe(deal.creator);
  // the PDF prints the details too (finalizeForSend reads this flag when it writes the footer)
  await stripe(acct.key, 'POST', `/invoices/${invId}`, { metadata: { pdf_platform: '1' } });
  const x = readInvoices(deal.stripeInvoices).find((i) => i.id === invId);
  const bill = readBilling(deal.billing) || {};
  const greet = (String(bill.contact_name || '').split(/\s+/)[0]) || 'there';
  const links = String(deal.postedLinks || '').split(/\s+/).filter((u) => /^https?:\/\//.test(u));
  const live = links.length ? `The ${deal.brand} video is live:\n${links.map((u) => `${/youtu/i.test(u) ? 'YouTube Shorts' : /instagram/i.test(u) ? 'Instagram' : /tiktok/i.test(u) ? 'TikTok' : 'Link'}: ${u}`).join('\n')}\n\n` : '';
  const body = `Hi ${greet},\n\n${live}Here is the invoice for $${Number(x?.amount || deal.finalRate).toLocaleString('en-US')}, with the PDF attached. You can pay it by ${G.payMethodName(row)} using these details:\n\n${pick.details}\n\nPlease add the invoice number as the payment reference.\n\nBest,\n${deal.creator}'s Team`;
  const rt2 = (t) => { const out = []; for (let i = 0; i < t.length; i += 1900) out.push({ type: 'text', text: { content: t.slice(i, i + 1900) } }); return out; };
  await notion('PATCH', `/pages/${draftId}`, { properties: { Body: { rich_text: rt2(body) }, 'Stripe Invoice': { rich_text: [{ type: 'text', text: { content: `${part}|${invId}|bank` } }] }, Why: { rich_text: [{ type: 'text', text: { content: `Invoice by ${G.payMethodName(row)}: ${deal.creator}'s verified details from Creator Payment Details on the PDF and in the email (source: ${String(row.Source).slice(0, 80)}). No pay link.` } }] } } });
}



// Raise an invoice by hand for a deal (Harsh asked for a specific amount): draft it in the creator's Stripe and put
// the email in Approvals, in the deal's thread. Billing goes to the brand's saved details, else the brand name and email.
export async function raiseInvoiceNow(dealId, amountUsd, { notify = true, part = 'extra', pct = 100, dueDays = 0, forWhat = '', fields = [] } = {}) {
  const { openDeals } = await import('./briefs.js');
  const deal = (await openDeals({ withClosed: true })).find((d) => d.id.replace(/-/g, '') === String(dealId).replace(/-/g, ''));
  if (!deal) throw new Error('deal not found');
  const amount = Number(amountUsd);
  if (!(amount > 0)) throw new Error('amount must be a number above 0');
  const bill = readBilling(deal.billing) || { company_name: deal.brand, email: deal.brandEmail };
  // What this invoice covers goes on the Stripe line ("First 2 of 3 short-form videos"), the deal's deliverables otherwise
  const inv = await createStripeInvoice(forWhat ? { ...deal, deliverables: forWhat } : deal, part, part === 'extra' ? 100 : pct, { amountUsd: amount, billing: bill, dueDays: dueDays || dueDaysFor(deal), fields });
  const list = readInvoices(deal.stripeInvoices);
  list.push({ part, id: inv.id, status: 'draft', amount: inv.amount });
  await setDeal(deal.id, { 'Stripe Invoices': { rich_text: rt(writeInvoices(list)) }, 'Invoice Amount': { number: inv.amount } });
  return draftInvoiceEmail(deal, inv, { part, pct, forWhat, notify, bill });
}

// The email that carries a Stripe invoice to the brand. Also used for a Stripe draft whose email was rejected or
// retired: Manyfast x Chris, Nov 30, the final $750 sat as a draft in Stripe with no email, and "send the invoice"
// stopped with "Nothing left to invoice on this deal".
export async function draftInvoiceEmail(deal, inv, { part = 'extra', pct = 100, forWhat = '', notify = true, bill } = {}) {
  bill = bill || readBilling(deal.billing) || { company_name: deal.brand, email: deal.brandEmail };
  const { writeEmail, createDraft } = await import('./outbox.js');
  const mail = await writeEmail({ kind: 'Invoice', deal, facts: { amount: `$${inv.amount}`, part: part === 'upfront' ? `the ${pct}% upfront payment (${deal.paymentTerms})` : 'the agreed fee', billed_to: bill.company_name, pay_link: '{{invoice_link}}', deliverables: forWhat || deal.deliverables, posted_links: forWhat ? undefined : (deal.postedLinks || undefined), ...(String(deal.sendWithInvoice || '').trim() ? { added_below_word_for_word: String(deal.sendWithInvoice).trim().slice(0, 1500), note_on_added: 'This text from Harsh is added under the pay link as it is. Do not repeat it, do not say any of it is still coming, and do not contradict it.' } : {}) } });
  let body = String(mail.body);
  if (!body.includes('{{invoice_link}}')) body = body.replace(/\n(Best|Thanks|Regards|Cheers)[\s\S]*$/i, (sig) => `\n\nYou can pay here: {{invoice_link}}\n${sig}`);
  if (!body.includes('{{invoice_link}}')) body += `\n\nYou can pay here: {{invoice_link}}`;
  // "Send With Invoice" on the deal goes into this email word for word (ad codes, links), then is cleared, so the brand
  // gets one email instead of two (Harsh, Dec 23, SpeakOn x Chris: "raise the invoice and add the ad codes in it")
  const extra = String(deal.sendWithInvoice || '').trim();
  if (extra) body = withExtra(body, extra);
  const r = await createDraft({ kind: 'Invoice', deal, subject: mail.subject, body, why: `Invoice for $${inv.amount} drafted in ${deal.creator}'s Stripe${inv.account ? ` (${inv.account})` : ''}, billed to ${bill.company_name}${bill.email ? ' <' + bill.email + '>' : ''}. Sending finalizes it in Stripe and replies in the ${deal.brand} thread with the pay link and PDF.`, stripeInvoice: `${part}|${inv.id}`, notify });
  if (extra && r.id) await setDeal(deal.id, { 'Send With Invoice': { rich_text: [] } }).catch(() => {});
  return { invoice: inv.id, amount: inv.amount, account: inv.account, billed_to: bill.company_name, draft: r.id || null, skipped: r.skipped || false };
}

// Pure. The extra text goes before the sign-off ("Best," / "Thanks,"), else at the end.
export function withExtra(body, extra) {
  const m = String(body).match(/\n\s*(Best|Thanks|Regards|Cheers|Kind regards|Best regards)\b[^\n]*\n[\s\S]*$/i);
  return m ? `${body.slice(0, m.index).trimEnd()}\n\n${extra}\n\n${body.slice(m.index).replace(/^\s+/, '')}` : `${String(body).trimEnd()}\n\n${extra}`;
}

// Invoice for a deal whose brand collects invoices on a platform instead of by email (Faved, creator.co: "upload an
// invoice as a PDF with our address and your bank or PayPal details", Semrush x Lindsay, Nov 5). Raised in the creator's
// Stripe, finalized with their payment details printed on it, and handed back as the PDF to upload. No email is drafted.
export async function invoicePdfForPlatform(dealId, { amountUsd, billingText, payment, stripeBankOnly = false } = {}) {
  const { openDeals } = await import('./briefs.js');
  let deal = (await openDeals({ withClosed: true })).find((d) => d.id.replace(/-/g, '') === String(dealId).replace(/-/g, ''));
  if (!deal) throw new Error('deal not found');
  const props = {};
  if (String(payment || '').trim()) await saveCreatorPayment(deal.creator, payment, 'for a platform invoice').catch((e) => console.error('creator payment save', e.message));
  if (String(billingText || '').trim()) { props['Billing Details'] = { rich_text: rt(billingText) }; deal = { ...deal, billing: String(billingText).trim() }; }
  if (Object.keys(props).length) await setDeal(deal.id, props);
  // One set of bank details on the PDF (Harsh, Dec 3, INV-007 Weglot x Lindsay showed Relay and Stripe's both): when the
  // creator's Stripe prints its own bank-transfer block, our manual details are left off
  const stripeBank = stripeBankOnly || await stripeBankTransferOn(deal.creator).catch(() => false);
  if (!stripeBank && !(await paymentDetails(deal))) throw new Error(`${deal.creator} has no verified bank or PayPal details. Harsh fills them in Creator Payment Details (from what ${deal.creator} sent) and ticks Verified, then the invoice can be made`);
  const bill = readBilling(deal.billing);
  if (!bill) throw new Error('no billing details for this invoice: pass who it is billed to as "Company: ... | Address: ..."');
  const amount = Number(amountUsd) || Number(deal.finalRate);
  if (!(amount > 0)) throw new Error('no amount: the deal has no Final Rate USD, so give the amount');
  const inv = await createStripeInvoice(deal, 'extra', 100, { amountUsd: amount, billing: bill, withPayment: !stripeBank });
  const fin = await finalizeForSend(deal.creator, inv.id);
  if (!fin.pdf) throw new Error('Stripe made the invoice but the PDF could not be downloaded; it is in ' + deal.creator + "'s Stripe as " + (fin.number || inv.id));
  const list = readInvoices(deal.stripeInvoices);
  list.push({ part: 'extra', id: inv.id, status: 'sent', amount: inv.amount });
  await setDeal(deal.id, { 'Stripe Invoices': { rich_text: rt(writeInvoices(list)) }, 'Invoice Amount': { number: inv.amount }, 'Invoice Number': { rich_text: rt(fin.number || '') }, 'Next Action': { rich_text: rt(`Upload invoice ${fin.number || ''} (PDF sent on WhatsApp) where the brand asked, then tell the PM it is uploaded`) } }).catch(() => {});
  return { deal, number: fin.number, amount: fin.amount, billed_to: bill.company_name, pdf: fin.pdf };
}

// A look at the draft invoice before it is sent: what the brand will see, built from the draft in Stripe
// The same preview as a PDF, so it can be opened on WhatsApp next to the draft card (WhatsApp can't show HTML)
export async function previewInvoicePdf(creator, invoiceId, deal = null) {
  const { PDFDocument, StandardFonts, rgb } = await import('pdf-lib');
  const acct = await creatorStripe(creator);
  if (!acct) throw new Error(`${creator}'s Stripe is not connected`);
  const inv = await stripe(acct.key, 'GET', `/invoices/${invoiceId}`, { 'expand[]': 'customer' });
  const c = typeof inv.customer === 'object' ? inv.customer : {};
  const usd = (cents) => '$' + (Number(cents || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2 });
  const addr = c.address ? [c.address.line1, c.address.line2, c.address.city, c.address.state, c.address.postal_code, c.address.country].filter(Boolean).join(', ') : '';
  const from = deal ? await invoiceText(deal, { withPayment: inv.metadata?.pdf_platform === '1' }).catch(() => '') : (inv.footer || '');
  const doc = await PDFDocument.create();
  const reg = await doc.embedFont(StandardFonts.Helvetica), bold = await doc.embedFont(StandardFonts.HelveticaBold);
  const W = 595.28, H = 841.89, M = 56;
  let pg = doc.addPage([W, H]), y = H - M;
  const safe = (t) => String(t || '').normalize('NFKD').replace(/[^\x20-\x7E\n]/g, '');
  const line = (t, { size = 11, font = reg, color = rgb(0.1, 0.11, 0.13), x = M } = {}) => {
    for (const raw of safe(t).split('\n')) {
      let cur = '';
      for (const w of raw.split(' ')) { const nx = cur ? cur + ' ' + w : w; if (font.widthOfTextAtSize(nx, size) > W - x - M && cur) { pg.drawText(cur, { x, y: (y -= size * 1.45), size, font, color }); cur = w; } else cur = nx; }
      pg.drawText(cur, { x, y: (y -= size * 1.45), size, font, color });
      if (y < M + 40) { pg = doc.addPage([W, H]); y = H - M; }
    }
  };
  const muted = rgb(0.42, 0.45, 0.5);
  line('PREVIEW - draft, not sent yet. Stripe adds the number and PDF when you press Send.', { size: 8, color: rgb(0.6, 0.4, 0) });
  y -= 6; line('Invoice', { size: 24, font: bold });
  line(`${String(inv.currency || 'usd').toUpperCase()} - due ${inv.days_until_due || DUE_DAYS} days after sending`, { size: 10, color: muted });
  y -= 10; line('BILL TO', { size: 9, font: bold, color: muted });
  line(c.name || inv.customer_name || '', { font: bold }); if (c.email || inv.customer_email) line(c.email || inv.customer_email); if (addr) line(addr, { size: 10 });
  for (const f of inv.custom_fields || []) line(`${f.name}: ${f.value}`, { size: 10 });
  y -= 10;
  if (from) { for (const block of from.split('\n\n')) { const [head, ...rest] = block.split('\n'); line(head.replace(/:$/, '').toUpperCase(), { size: 9, font: bold, color: muted }); line(rest.join('\n'), { size: 10.5 }); y -= 8; } }
  else { line('FROM', { size: 9, font: bold, color: muted }); line(`${creator}'s business details from Stripe (added by Stripe when the invoice is sent)`); y -= 8; }
  if (inv.description) { line(inv.description, { size: 10.5 }); y -= 4; }
  pg.drawLine({ start: { x: M, y: y - 6 }, end: { x: W - M, y: y - 6 }, thickness: 0.6, color: muted }); y -= 10;
  for (const l of inv.lines?.data || []) { const amt = usd(l.amount); line(l.description, { size: 10.5 }); pg.drawText(amt, { x: W - M - reg.widthOfTextAtSize(amt, 10.5), y, size: 10.5, font: reg }); }
  y -= 8; const tot = usd(inv.amount_due || inv.total); line('Total due', { size: 14, font: bold }); pg.drawText(tot, { x: W - M - bold.widthOfTextAtSize(tot, 14), y, size: 14, font: bold });
  const bytes = await doc.save();
  return { filename: 'Invoice preview.pdf', mimeType: 'application/pdf', data: Buffer.from(bytes).toString('base64') };
}

export async function previewInvoiceHtml(creator, invoiceId) {
  const acct = await creatorStripe(creator);
  if (!acct) throw new Error(`${creator}'s Stripe is not connected`);
  const inv = await stripe(acct.key, 'GET', `/invoices/${invoiceId}`, { 'expand[]': 'customer' });
  const lines = (inv.lines?.data || []);
  const c = typeof inv.customer === 'object' ? inv.customer : {};
  const esc = (x) => String(x ?? '').replace(/[&<>"]/g, (m) => ({ '&': '&amp;', '<': '&lt;', '>': '&gt;', '"': '&quot;' }[m]));
  const usd = (cents) => '$' + (Number(cents || 0) / 100).toLocaleString('en-US', { minimumFractionDigits: 2 });
  const due = new Date(Date.now() + (inv.days_until_due || DUE_DAYS) * 864e5).toLocaleDateString('en-US', { day: 'numeric', month: 'long', year: 'numeric' });
  const addr = c.address ? [c.address.line1, c.address.line2, c.address.city, c.address.state, c.address.postal_code, c.address.country].filter(Boolean).join(', ') : '';
  const fields = (inv.custom_fields || []).map((f) => `<div>${esc(f.name)}: ${esc(f.value)}</div>`).join('');
  return `<!doctype html><html><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1"><title>Invoice preview</title>
<style>body{margin:0;background:#f4f5f7;font:15px/1.5 -apple-system,BlinkMacSystemFont,"Segoe UI",Inter,sans-serif;color:#1a1d24}.w{max-width:720px;margin:24px auto;padding:0 16px}
.bn{background:#fff7e0;border:1px solid #f0d58a;color:#7a5a00;border-radius:10px;padding:10px 14px;font-size:13px;margin-bottom:14px}
.c{background:#fff;border-radius:12px;box-shadow:0 1px 3px rgba(0,0,0,.08);padding:32px}h1{margin:0 0 4px;font-size:26px}.m{color:#6b7280;font-size:13px}
.g{display:grid;grid-template-columns:1fr 1fr;gap:18px;margin:26px 0}.k{font-size:12px;text-transform:uppercase;letter-spacing:.05em;color:#6b7280;margin-bottom:4px}
table{width:100%;border-collapse:collapse;margin-top:8px}th{text-align:left;font-size:12px;text-transform:uppercase;color:#6b7280;border-bottom:1px solid #e5e7eb;padding:8px 0}
td{padding:12px 0;border-bottom:1px solid #f0f1f3}.r{text-align:right}.t{font-size:18px;font-weight:700}</style></head><body><div class="w">
<div class="bn">Preview of the draft in ${esc(creator)}'s Stripe (${esc(acct.account)}). Nothing has been sent. Stripe gives it a number, a pay link and a PDF when you press Send in Approvals.</div>
<div class="c"><h1>Invoice</h1><div class="m">Draft · ${esc(inv.currency?.toUpperCase())} · due ${esc(due)} (${inv.days_until_due || DUE_DAYS} days after sending)</div>
<div class="g"><div><div class="k">From</div><div><b>${esc(creator)}</b></div><div class="m">Stripe account: ${esc(acct.account)}</div></div>
<div><div class="k">Bill to</div><div><b>${esc(c.name || inv.customer_name || '')}</b></div><div>${esc(c.email || inv.customer_email || '')}</div>${addr ? `<div class="m">${esc(addr)}</div>` : ''}${fields}</div></div>
${inv.description ? `<p>${esc(inv.description)}</p>` : ''}
<table><tr><th>Description</th><th class="r">Amount</th></tr>${lines.map((l) => `<tr><td>${esc(l.description)}</td><td class="r">${usd(l.amount)}</td></tr>`).join('')}
<tr><td class="t">Total due</td><td class="r t">${usd(inv.amount_due || inv.total)}</td></tr></table></div></div></body></html>`;
}

// Correct who a draft invoice is billed to (details the brand gave earlier, read by hand): saves them on the deal and
// updates the draft's customer in the creator's Stripe. Only for drafts, never a sent invoice.
export async function setBillingOnDraft(dealId, billing) {
  const { openDeals } = await import('./briefs.js');
  const deal = (await openDeals({ withClosed: true })).find((d) => d.id.replace(/-/g, '') === String(dealId).replace(/-/g, ''));
  if (!deal) throw new Error('deal not found');
  if (!billing?.company_name) throw new Error('company_name is required');
  await setDeal(deal.id, { 'Billing Details': { rich_text: rt(JSON.stringify({ ...billing, at: todayIST() })) } });
  const acct = await creatorStripe(deal.creator);
  const out = [];
  for (const x of readInvoices(deal.stripeInvoices).filter((i) => i.status === 'draft')) {
    const inv = await stripe(acct.key, 'GET', `/invoices/${x.id}`);
    if (inv.status !== 'draft') continue;
    const [line1, ...rest] = String(billing.address || '').split(/\s*\|\s*/);
    await stripe(acct.key, 'POST', `/customers/${inv.customer}`, {
      name: billing.company_name, email: billing.email || undefined,
      address: billing.address ? { line1: line1.slice(0, 200), line2: rest.join(', ').slice(0, 200) || undefined, city: billing.city, state: billing.state, postal_code: billing.postal_code, country: billing.country_code } : undefined,
    });
    const fields = await invoiceFields(deal.creator, billing);
    if (fields.length) await stripe(acct.key, 'POST', `/invoices/${x.id}`, { custom_fields: fields });
    out.push(x.id);
  }
  return { updated: out };
}

// Put every draft invoice on a deal onto the current due period
export async function setDraftDue(dealId, days = DUE_DAYS) {
  const { openDeals } = await import('./briefs.js');
  const deal = (await openDeals({ withClosed: true })).find((d) => d.id.replace(/-/g, '') === String(dealId).replace(/-/g, ''));
  if (!deal) throw new Error('deal not found');
  const acct = await creatorStripe(deal.creator);
  const out = [];
  for (const x of readInvoices(deal.stripeInvoices).filter((i) => i.status === 'draft')) {
    const inv = await stripe(acct.key, 'POST', `/invoices/${x.id}`, { days_until_due: days });
    out.push({ id: x.id, days: inv.days_until_due });
  }
  return { updated: out };
}

// The brand paid a Stripe invoice another way (bank transfer to the details on the PDF): Stripe can't see that,
// so Harsh presses Paid. The invoice is marked paid outside Stripe (so the pay link closes), the deal goes to Paid
// and the deal's unpaid revenue rows are ticked Paid.
export async function markPaidByHand(dealId) {
  const p = await notion('GET', `/pages/${dealId}`);
  const get = (n) => plain(p.properties?.[n]);
  const creator = get('Creator'), brand = get('Brand Name') || '';
  const list = readInvoices(get('Stripe Invoices'));
  const acct = list.some((i) => i.status === 'sent') ? await creatorStripe(creator).catch(() => null) : null;
  for (const x of list.filter((i) => i.status === 'sent')) {
    if (acct) { try { await stripe(acct.key, 'POST', `/invoices/${x.id}/pay`, { paid_out_of_band: 'true' }); } catch { /* still recorded as paid here */ } }
    x.status = 'paid';
  }
  const today = todayIST();
  await setDeal(dealId, { 'Deal Stage': { select: { name: 'Paid' } }, 'Paid Date': { date: { start: today } }, 'Stripe Invoices': { rich_text: rt(writeInvoices(list)) }, 'Next Action': { rich_text: rt('Paid outside Stripe (marked by hand)') } });
  const k = (s) => String(s || '').toLowerCase().replace(/\b(ai|inc|llc|ltd|app|the|team|io|hq)\b/g, '').replace(/[^a-z0-9]+/g, '');
  const rows = await queryAll(DS.revenue, undefined, { useCache: false }).catch(() => []);
  let ticked = 0;
  for (const r of rows) {
    const t = `${plain(r.properties?.Brand) || ''} ${plain(r.properties?.['Video Title']) || ''}`;
    if (r.in_trash || plain(r.properties?.Paid) === true || String(plain(r.properties?.Creator) || '').toLowerCase() !== String(creator).toLowerCase()) continue;
    if (!plain(r.properties?.['Invoice Sent']) || !k(brand) || !k(t).includes(k(brand))) continue;
    await notion('PATCH', `/pages/${r.id}`, { properties: { Paid: { checkbox: true }, 'Payment Received': { date: { start: today } } } });
    ticked++;
  }
  return { ok: true, brand, creator, rows: ticked };
}

// Billing details a brand sent as a screenshot or PDF instead of typing them (Emergent x Chris, Nov 23: "billing details"
// came as a PNG, the deal's Billing Details stayed empty and the invoice was never raised). Reads the attachments with
// Gemini's vision. Only the company, address, tax ID and billing email are taken; bank details in a file are never read.
export const BILLING_ASK = /\b(billing|invoic(e|ing)|company|entity)\s+(details|info(rmation)?|address)\b|\bbill(ed)?\s+to\b/i;
export function billingFiles(attachments = []) {
  return (attachments || []).filter((a) => a?.data && /^(image\/(png|jpe?g|webp)|application\/pdf)$/i.test(a.mimeType || '') && !/agreement|contract|w-?[89]|nda|invoice/i.test(a.filename || '')).slice(0, 3);
}
export async function billingFromFiles(email) {
  const files = billingFiles(email?.attachments);
  if (!files.length) return null;
  const { gemini, hasGemini } = await import('./gemini.js');
  if (!hasGemini()) return null;
  const content = [
    ...files.map((a) => ({ type: /pdf/i.test(a.mimeType) ? 'document' : 'image', source: { type: 'base64', media_type: a.mimeType, data: a.data } })),
    { type: 'text', text: 'These files are from a brand that is paying a content creator. If they show the company details to put on an invoice, return ONLY JSON: {"company_name":"","address":"","country_code":"","tax_id":"","email":"","note":""}. Copy the text exactly as written. country_code is two letters (e.g. US, GB). note: any instruction about the invoice itself (taxes to leave off, a PO number), else "". Leave a field "" if it is not there. If the files show no invoice company details, return {"company_name":""}.' },
  ];
  const r = await gemini({ max_tokens: 400, messages: [{ role: 'user', content }] }, { lite: true });
  const txt = (r.content || []).map((c) => c.text || '').join('');
  let j = null; try { j = JSON.parse((txt.match(/\{[\s\S]*\}/) || ['{}'])[0]); } catch { return null; }
  if (!j?.company_name || String(j.company_name).trim().length < 2) return null;
  const out = {}; for (const k of ['company_name', 'address', 'country_code', 'tax_id', 'email', 'note']) if (String(j[k] || '').trim()) out[k] = String(j[k]).trim().slice(0, 300);
  out.source = 'attachment';
  return out;
}


// The billing-details ask once the video is live, and every reminder after it, in fixed wording built from Harsh's
// billing_on_approval line (Nov 18), so it goes out on its own like that one (Harsh, Nov 24). Sent through the outbox
// as a fixed reply: only a leftover placeholder holds it. { sent } | { waiting } when a copy already sits in Approvals.
export const BILLING_ASK_FIRST = 'Hi {name},\n\nCould you please send over your company\'s billing details (registered company name, billing email, full address, and VAT or tax ID if you have one)? That way we can raise the invoice for this collaboration.\n\nBest,\n{creator}\'s Team';
export const BILLING_ASK_REMINDER = 'Hi {name},\n\nJust following up on this. Could you please send over your company\'s billing details (registered company name, billing email, full address, and VAT or tax ID if you have one)? That way we can raise the invoice for this collaboration.\n\nBest,\n{creator}\'s Team';
// Any email of ours in the thread (a hand-written reply, an approval email, an AI draft) that already asked the brand
// for its billing details in the last 3 days, or is waiting in Approvals with that ask, makes a billing reminder a
// duplicate. sentRecently only knew the billing templates, so a reply Harsh sent by hand asking for the details left the
// reminder cadence running (PM LESSONS "No repeat billing-details requests if already provided or requested", Dreamina x
// Chris, Nov 26-27: Harsh's reply to Jenny asked for the company details and the Nov 26 billing reminder had to be
// rejected). rows: [{ status, body, created, sentAt }]. Returns the row that asked, or null. Pure.
export const BILLING_ASK_TEXT = /\b(send|share|provide|forward|need)\b[^.?\n]{0,60}\bbilling\s+(details|info(rmation)?|address)\b|\bregistered company name\b/i;
export function billingAskedIn(rows = [], { days = BILLING_GAP_DAYS, now = Date.now() } = {}) {
  const cutoff = now - days * 864e5;
  const strip = (s) => String(s || '').replace(/<br\s*\/?>/gi, '\n').replace(/<[^>]+>/g, ' ');
  for (const r of rows || []) {
    if (!['Sent', 'Draft'].includes(r?.status)) continue;
    const t = Date.parse(r.sentAt || r.created || '');
    if (!(t >= cutoff)) continue;
    if (BILLING_ASK_TEXT.test(strip(r.body))) return r;
  }
  return null;
}
async function billingAskedInThread(OUTBOX_DS, threadId) {
  if (!threadId) return null;
  const r = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 50, filter: { and: [
    { property: 'Gmail Thread ID', rich_text: { equals: threadId } },
    { timestamp: 'created_time', created_time: { on_or_after: new Date(Date.now() - BILLING_GAP_DAYS * 864e5).toISOString() } },
  ] } }).catch(() => ({ results: [] }));
  const rows = (r.results || []).map((p) => ({ status: p.properties?.Status?.select?.name, body: plain(p.properties?.Body), created: p.created_time, sentAt: p.properties?.['Sent At']?.date?.start || '' }));
  return billingAskedIn(rows);
}

// The brand wrote after our last email: a "just following up on this" billing reminder would ignore what they said.
// Polar x Valeri, Dec 3 (morning check Dec 4): Ushni approved the revised cut at 19:47 UTC and asked "let me know the best
// way to send over payment", and at 19:57 the heartbeat drafted "Just following up on this. Could you please send over
// your company's billing details", answering a question she never asked (rule 62: a brand asking how to pay us is
// Harsh's question). Their email is answered first (reply check / Harsh); the reminder cadence resumes after our reply. Pure.
// The billing ask is the "thanks for approving the video" template only while the brand's approval is still unanswered.
// Once we have written after it (KooKo AI x Valeri, Dec 21: the publish_instructions_ack thanked Sophia at 21:25 UTC and
// billing_on_approval thanked her again with "we'll get it posted as soon as possible" 22 minutes later; Dec 22 morning
// check), or a billing ask already went, the plain billing ask goes instead. Pure.
export function billingAskIsPlain(deal = {}) {
  if (deal.billingRequested) return true;
  return Number.isFinite(Date.parse(deal.lastOur || '')) && !brandWroteLast(deal);
}

export function brandWroteLast(deal = {}) {
  const b = Date.parse(deal.lastBrand || ''), o = Date.parse(deal.lastOur || '');
  if (!Number.isFinite(b)) return false;
  return !Number.isFinite(o) || b > o;
}

export async function sendBillingAsk(deal, { auto = true } = {}) {
  if (!deal?.threadId || !deal.brandEmail) return { sent: false, why: 'no email thread on the deal' };
  // Upfluence x Duncan, Dec 17: no billing ask on a deal the brand pays through its platform, and never to a notifier
  if (dealPaidThroughPlatform(deal)) return { sent: false, why: `paid through ${dealPaidThroughPlatform(deal)}, no invoice` };
  if (AUTOMATED_SENDER.test(String(deal.brandEmail).trim())) return { sent: false, why: `${deal.brandEmail} is an automated notification address` };
  const R = await import('./replytemplates.js');
  const { createDraft, autoSend, OUTBOX_DS } = await import('./outbox.js');
  const key = deal.billingRequested ? 'billing_reminder' : 'billing_after_post';
  const recent = await R.sentRecently(OUTBOX_DS, deal.threadId, key);
  if (recent === 'waiting') return { sent: false, waiting: true, why: 'a copy is already waiting in Approvals' };
  if (recent) return { sent: false, waiting: true, why: 'already went in the last 3 days' };
  const asked = await billingAskedInThread(OUTBOX_DS, deal.threadId);
  if (asked) return { sent: false, waiting: true, why: `our ${asked.status === 'Draft' ? 'waiting draft' : 'email'} in the thread already asks for the billing details (${String(asked.sentAt || asked.created).slice(0, 10)})` };
  const body = R.fillTemplate(deal.billingRequested ? BILLING_ASK_REMINDER : BILLING_ASK_FIRST, { from: deal.brandEmail, deal });
  const r = await createDraft({ kind: 'Billing details', deal, subject: `Re: ${deal.threadSubject || deal.brand}`, body, video: deal.linkedVideo, notify: !auto, why: `Fixed reply (${auto ? 'sent on its own' : 'waiting for you: the video has no live links on the deal yet'}) [template:${key}]: ${deal.brand} × ${deal.creator}, the invoice needs the company details` });
  if (!r?.created || !r.id) return { sent: false, why: r?.reason || 'draft not made' };
  if (!auto) return { sent: false, drafted: true };
  const s = await autoSend(r.id);
  if (s?.held) return { sent: false, waiting: true, why: s.why };
  return { sent: true };
}

// The fee for a deal that has none: the signed contract on the deal first (its PDF, read by Gemini), then an agreed
// rate written in the deal's memory ("AGREED: Rate: $1200", "Rate 1400 USD"). { amount, from } or null. Harsh is told
// whenever it is used (Luma x Chris, Nov 24: the $1,300 sat in the signed NJ Agency agreement)
export function rateFromMemory(memory) {
  const agreed = String(memory || '').split(/<br\s*\/?>|\n/).find((l) => /^\s*AGREED:/i.test(l)) || '';
  if (/rate[^.]{0,20}\b(not|tbd|unknown|pending|no\b)/i.test(agreed)) return null;
  const m = agreed.match(/\brate\b[^.$\d]{0,12}(?:US)?\$\s?([\d,]{3,7})(?!\s*%)/i) || agreed.match(/\brate\b[^.$\d]{0,12}([\d,]{3,7})\s*(?:USD|US\$|dollars)/i);
  const n = m ? Number(m[1].replace(/,/g, '')) : 0;
  if (!(n >= 50 && n <= 100000)) return null;
  // Bug hunter, Dec 6 (ElevenLabs x Valeri): the memory writer put our own fresh quote on the AGREED line ("AGREED: rate
  // $350 USD for 30 days of whitelisting" from "us stated rate ... is $350"), the fee step took it as the deal's fee and
  // the billing ask went to Yulia on its own for an add-on she never accepted, on a deal paid long ago. A rate for an
  // add-on (whitelisting, usage rights, boosting, ad codes) is not the collaboration's fee, and an amount only our side
  // ever named in HISTORY is a quote waiting on the brand (rule 82), not an agreement.
  const clause = agreed.slice(m.index, m.index + 120);
  if (/\b(whitelist\w*|white-list\w*|usage(\s+rights)?|licens\w*|boost\w*|spark\s+ads?|paid\s+ads?|ad\s+codes?|paid\s+media|exclusivity)\b/i.test(clause)) return null;
  if (onlyWeNamedIt(memory, n)) return null;
  return n;
}
// True when the HISTORY lines that carry this amount all come from our side (us / creator) and none from the brand.
// Pure. No HISTORY line with the amount = false (an older memory without history keeps working).
export function onlyWeNamedIt(memory, amount) {
  const lines = String(memory || '').split(/<br\s*\/?>|\n/).map((l) => l.trim());
  const digits = String(Math.round(Number(amount)));
  const withIt = lines.filter((l) => /^\d{4}-\d{2}-\d{2}\s/.test(l) && l.replace(/[,\\]/g, '').includes(digits));
  if (!withIt.length) return false;
  const who = (l) => (l.match(/^\d{4}-\d{2}-\d{2}\s+(\w+)/) || [])[1]?.toLowerCase() || '';
  return withIt.every((l) => ['us', 'we', 'creator', 'noocap'].includes(who(l)));
}
// A repeat campaign in the same email thread (Luma AI x Chris #2, Dec 21): the December agreement ($1,500) was signed in
// the old deal's thread before the new brief opened BD-107, so it was filed on the first deal and the new deal had no fee,
// no contract and no invoice. A signed contract on the same thread that came in after the other deal's invoice went
// belongs to the new deal. Pure: picks the contract ids to read and the ones to move.
export function threadContracts(dealId, own, sameThread, otherDeals) {
  const key = (x) => String(x || '').replace(/-/g, '');
  const ownIds = new Set(own.map(key));
  // the latest day an invoice went out on another deal in this thread: contracts after it are for a newer campaign
  const lastInvoiced = otherDeals.map((d) => d.invoiceSent || '').filter(Boolean).sort().pop() || '';
  const later = sameThread.filter((c) => /signed/i.test(c.status || '') && !ownIds.has(key(c.id)) && lastInvoiced && String(c.received || '').slice(0, 10) > lastInvoiced
    && !(c.deals || []).some((d) => key(d) === key(dealId) || !otherDeals.some((o) => key(o.id) === key(d))));
  later.sort((a, b) => String(b.received).localeCompare(String(a.received)));
  return { read: [...own, ...later.map((c) => c.id)], move: later.slice(0, 1).map((c) => c.id) };
}

export async function findDealFee(deal) {
  try {
    const page = await notion('GET', `/pages/${String(deal.id).replace(/-/g, '')}`);
    let ids = (page.properties?.Contracts?.relation || []).map((r) => r.id);
    let move = [];
    const thread = plain(page.properties?.['Thread ID']) || deal.threadId;
    if (thread) {
      try {
        const { CONTRACTS_DS } = await import('./contracttrack.js');
        const cs = await notion('POST', `/data_sources/${CONTRACTS_DS}/query`, { page_size: 20, filter: { property: 'Thread ID', rich_text: { equals: thread } } });
        const same = (cs.results || []).map((c) => ({ id: c.id, status: c.properties?.Status?.select?.name || '', received: c.properties?.Received?.date?.start || '', deals: (c.properties?.Deal?.relation || []).map((r) => r.id) }));
        const otherIds = [...new Set(same.flatMap((c) => c.deals))].filter((d) => d.replace(/-/g, '') !== String(deal.id).replace(/-/g, ''));
        const others = [];
        for (const d of otherIds) { const o = await notion('GET', `/pages/${d.replace(/-/g, '')}`).catch(() => null); if (o) others.push({ id: o.id, invoiceSent: o.properties?.['Invoice Sent Date']?.date?.start || '' }); }
        ({ read: ids, move } = threadContracts(deal.id, ids, same, others));
      } catch (e) { console.error('thread contracts', e.message); }
    }
    for (const id of ids) {
      const c = await notion('GET', `/pages/${String(id).replace(/-/g, '')}`);
      if (!/signed/i.test(c.properties?.Status?.select?.name || '')) continue;
      for (const f of c.properties?.File?.files || []) {
        const url = f.file?.url || f.external?.url;
        if (!url || !/\.pdf(\?|$)/i.test(url)) continue;
        const buf = Buffer.from(await (await fetch(url)).arrayBuffer());
        if (buf.length < 500 || buf.length > 12e6) continue;
        const { gemini, hasGemini } = await import('./gemini.js');
        if (!hasGemini()) break;
        const r = await gemini({ max_tokens: 200, messages: [{ role: 'user', content: [
          { type: 'document', source: { type: 'base64', media_type: 'application/pdf', data: buf.toString('base64') } },
          { type: 'text', text: 'This is a signed agreement between a brand (or its agency) and a content creator. Return ONLY JSON {"total_fee_usd": number or null, "quote": ""}: the TOTAL fee the creator is paid, in US dollars, including any fee the agreement itself says is included (usage or ad rights listed in the total), and quote the exact sentence that states that total. null if it is not in USD or not stated.' },
        ] }] }, { lite: true });
        const txt = (r.content || []).map((x) => x.text || '').join('');
        let j = null; try { j = JSON.parse((txt.match(/\{[\s\S]*\}/) || ['{}'])[0]); } catch { j = null; }
        const n = Number(j?.total_fee_usd);
        // The quote must really carry that number, so a misread can't set a fee
        const digits = String(j?.quote || '').replace(/[,\s]/g, '');
        if (n >= 50 && n <= 100000 && digits.includes(String(Math.round(n)))) {
          // the contract found on the thread is moved onto this deal, so the next reader sees it here
          if (move.includes(id)) await notion('PATCH', `/pages/${String(id).replace(/-/g, '')}`, { properties: { Deal: { relation: [{ id: deal.id }] } } }).catch(() => {});
          return { amount: Math.round(n), from: `the signed contract ("${String(j.quote).slice(0, 140)}")` };
        }
      }
    }
  } catch (e) { console.error('fee from contract', e.message); }
  const m = rateFromMemory(deal.memory);
  return m ? { amount: m, from: 'the agreed rate in the deal\'s email history' } : null;
}

// ── Reissue (Harsh, Dec 22, Dreamina x Chris: "mistakenly sent the previous invoice ... draft a new reply and share
// that"). Ticking "Reissue Invoice" on a deal cancels every unpaid invoice on it in the creator's Stripe, raises one new
// invoice for what is still owed (with the publishing date, account and link, see publishMemo) and puts a fixed reply
// in Approvals saying it replaces the earlier ones. Nothing is emailed until Harsh taps Send. The tick is cleared.
// A revision the brand asked for says only that (Luma AI x Chris #2, Dec 22: the second check held "It has the details
// your finance team asked for" because NJ Agency never asked for publishing details). The details block is for a reissue
// whose brand listed invoice requirements (ViralVibe).
export function reissueBody({ name, oldNumbers = [], amount, company, payee, memo, creator, revisedFrom = 0 }) {
  const usd = (n) => `$${Number(n).toLocaleString('en-US')}`;
  const old = `the earlier invoice${oldNumbers.length > 1 ? 's' : ''}${oldNumbers.length ? ` (${oldNumbers.join(', ')})` : ''}, which ${oldNumbers.length > 1 ? 'are' : 'is'} now cancelled`;
  if (revisedFrom) return [`Hi ${name || 'there'},`, '', `As you asked, the invoice is now revised to ${usd(amount)} instead of ${usd(revisedFrom)}, and it replaces ${old}.`, '',
    `The revised invoice is attached, and you can pay here: {{invoice_link}}`, '', 'Best,', `${creator}'s Team`].join('\n');
  return [`Hi ${name || 'there'},`, '',
    `Please use the invoice attached here and disregard ${old}. It has the details your finance team asked for:`, '',
    `Bill to: ${company}`, ...(memo ? memo.split('\n') : []), ...(payee ? [`Payee: ${payee.replace(/\n+/g, ', ')}`] : []), '',
    `The invoice for ${usd(amount)} is attached, and you can pay here: {{invoice_link}}`, '', 'Best,', `${creator}'s Team`].join('\n');
}

// Harsh ticks "Cancel Invoice" on a deal: every unpaid Stripe invoice on it is voided (a draft is deleted), the deal's
// Pay Link and Invoice Number are cleared, and no new invoice is raised and nothing is emailed (Fotor x Chris, Dec 22:
// INV-022 was made only to read Stripe bank details that a Hong Kong customer never gets). The PM clears the tick.
export async function runCancels({ say = async () => {} } = {}) {
  const r = await notion('POST', `/data_sources/${DS.deals}/query`, { page_size: 10, filter: { property: 'Cancel Invoice', checkbox: { equals: true } } }).catch(() => ({ results: [] }));
  const out = [];
  for (const p of r.results || []) {
    const name = `${plain(p.properties?.['Brand Name'])} × ${plain(p.properties?.Creator)}`;
    const untick = (extra = {}) => setDeal(p.id, { 'Cancel Invoice': { checkbox: false }, ...extra }).catch(() => {});
    try {
      const list = readInvoices(plain(p.properties?.['Stripe Invoices']));
      const done = [], kept = [];
      for (const x of list) {
        try { await voidDealInvoice(p.id, x.id); done.push(x.id); } catch (e) { kept.push(`${x.id}: ${String(e.message).slice(0, 80)}`); }
      }
      await untick(done.length ? { 'Invoice Number': { rich_text: [] }, 'Pay Link': { url: null } } : {});
      const line = `🗑️ **Invoice cancelled: ${name}** · ${done.length} voided in Stripe, nothing emailed${kept.length ? ` · not cancelled: ${kept.join('; ')}` : ''}`;
      out.push(line); await say(line).catch(() => {});
    } catch (e) { await untick(); out.push(`cancel failed ${name}: ${String(e.message).slice(0, 120)}`); }
  }
  return out;
}

export async function runReissues({ say = async () => {} } = {}) {
  const r = await notion('POST', `/data_sources/${DS.deals}/query`, { page_size: 10, filter: { property: 'Reissue Invoice', checkbox: { equals: true } } }).catch(() => ({ results: [] }));
  const out = [];
  for (const p of r.results || []) {
    // the brand's newest email asked for the invoice at exactly the fee now on the deal: send it, no tap needed
    let auto = false, revisedFrom = 0;
    try {
      const fee = Number(p.properties?.['Final Rate USD']?.number) || 0;
      const { readTranscript } = await import('./memory.js');
      const last = [...(await readTranscript(p.id, 6000)).split(/\n(?=📨 )/)].reverse().find((b) => /^📨 [^·]+· brand/.test(b.trim())) || '';
      auto = fee > 0 && invoiceRevision(last) === fee;
      if (auto) revisedFrom = Number((last.match(/instead\s+of\s+\$\s?([\d,]+)/i) || [])[1]?.replace(/,/g, '')) || 0;
    } catch { /* drafted for Harsh instead */ }
    out.push(await reissueDeal(p, { say, auto, revisedFrom }));
  }
  return out;
}

// One deal: cancel its unpaid invoices, raise one new one, draft the email. auto = the brand asked for this exact
// change, so it is sent straight away (Harsh, Dec 22: "why can't you make the changes in the invoices and send directly")
export async function reissueDeal(p, { say = async () => {}, auto = false, revisedFrom = 0 } = {}) {
    let line = '';
    const untick = () => setDeal(p.id, { 'Reissue Invoice': { checkbox: false } }).catch(() => {});
    try {
      const { openDeals } = await import('./briefs.js');
      const deal = (await openDeals({ withClosed: true })).find((d) => d.id.replace(/-/g, '') === p.id.replace(/-/g, ''));
      if (!deal) { await untick(); return 'deal not found'; }
      const acct = await creatorStripe(deal.creator);
      if (!acct) throw new Error(`${deal.creator}'s Stripe is not connected`);
      const bill = readBilling(deal.billing);
      if (!bill) throw new Error('no billing details from the brand on the deal');
      // cancel every unpaid invoice; paid ones stay and count against the fee
      const old = [];
      let paid = 0;
      for (const x of readInvoices(deal.stripeInvoices)) {
        const inv = await stripe(acct.key, 'GET', `/invoices/${x.id}`);
        if (inv.status === 'paid') { paid += paidCents(inv) / 100; continue; }
        if (inv.status !== 'void') await voidDealInvoice(deal.id, x.id);
        else await setDeal(deal.id, { 'Stripe Invoices': { rich_text: rt(writeInvoices(readInvoices((await notion('GET', `/pages/${p.id}`)).properties?.['Stripe Invoices']?.rich_text?.map((t) => t.plain_text).join('')).filter((y) => y.id !== x.id))) } });
        if (inv.number && inv.status !== 'draft') old.push(inv.number); // a draft the brand never saw is not named to them
      }
      const owed = Math.round((Number(deal.finalRate) - paid) * 100) / 100;
      if (!(owed > 0)) throw new Error('nothing left to invoice after the paid invoices');
      const inv = await createStripeInvoice(deal, 'extra', 100, { amountUsd: owed, billing: bill, dueDays: dueDaysFor(deal) });
      const fresh = (await notion('GET', `/pages/${p.id}`)).properties?.['Stripe Invoices']?.rich_text?.map((t) => t.plain_text).join('') || '';
      await setDeal(deal.id, { 'Stripe Invoices': { rich_text: rt(writeInvoices([...readInvoices(fresh), { part: 'extra', id: inv.id, status: 'draft', amount: inv.amount }])) }, 'Invoice Amount': { number: inv.amount } });
      const { greetFirstName } = await import('./replytemplates.js');
      const payee = (await creatorBilling(deal.creator).catch(() => ({}))).company || '';
      const memo = (await stripe(acct.key, 'GET', `/invoices/${inv.id}`).catch(() => ({}))).description || '';
      const body = reissueBody({ name: greetFirstName(deal.brandEmail || ''), oldNumbers: old, amount: inv.amount, company: bill.company_name, payee, memo, creator: deal.creator, revisedFrom });
      const { createDraft, approveAndSend } = await import('./outbox.js');
      const d = await createDraft({ kind: 'Invoice', deal, subject: `Re: ${deal.threadSubject || deal.brand}`, body, stripeInvoice: `extra|${inv.id}`, notify: !auto,
        why: auto ? `Brand asked to revise the invoice to $${inv.amount}: reissued and sent on its own, replacing ${old.join(', ') || 'the earlier invoice'}` : `Needs you: reissued invoice for $${inv.amount} replacing ${old.join(', ') || 'the earlier invoice'} (cancelled in ${deal.creator}'s Stripe). Tap Send to finalize it and email it with the pay link and PDF.` });
      let sent = false;
      if (auto && d?.id) { try { await approveAndSend(d.id); sent = true; } catch (e) { line = ` (not sent: ${String(e.message).slice(0, 120)})`; } }
      await setDeal(deal.id, { 'Next Action': { rich_text: rt(sent ? `Revised invoice for $${inv.amount} sent, replacing ${old.join(', ')}. Waiting for payment` : `Reissued invoice for $${inv.amount} is in Approvals, replacing ${old.join(', ')}`) } }).catch(() => {});
      await say(sent ? `🧾 **${deal.brand} × ${deal.creator}**: they asked for the invoice at $${inv.amount}, so I cancelled ${old.join(', ')} and sent the revised one. ${deal.url || ''}` : `🧾 **${deal.brand} × ${deal.creator}**: cancelled ${old.join(', ') || 'the old invoice'} and drafted a new $${inv.amount} invoice with the publishing details. It's in Approvals for your tap${line}. ${deal.url || ''}`).catch(() => {});
      line = `${deal.brand} × ${deal.creator}: reissued $${inv.amount}${sent ? ' and sent' : d?.id ? ' (in Approvals)' : ' (email not made)'}${line}`;
    } catch (e) {
      await setDeal(p.id, { 'Next Action': { rich_text: rt(`Reissue failed: ${String(e.message).slice(0, 200)}`) } }).catch(() => {});
      line = `reissue failed: ${String(e.message).slice(0, 120)}`;
    }
    await untick();
    return line;
}

// "Could you please revise the invoice to $1,300 instead of $1,500" (Luma AI x Chris #2, Dec 22): the amount the brand
// wants on the invoice, or 0. Pure.
export function invoiceRevision(text) {
  const t = String(text || '').replace(/[’]/g, "'").replace(/\*/g, '');
  if (!/\binvoice/i.test(t)) return 0;
  const num = (x) => Number(String(x).replace(/,/g, ''));
  const m = t.match(/\b(?:revis|updat|chang|amend|correct|reissu|adjust|re-?issu|modif)\w*\s+(?:the\s+|your\s+|this\s+)?invoice\s+(?:amount\s+)?(?:to|for)\s+(?:USD\s*|US)?\$\s?([\d,]{2,9}(?:\.\d{2})?)/i)
    || t.match(/invoice[^.?!\n]{0,80}?(?:USD\s*|US)?\$\s?([\d,]{2,9}(?:\.\d{2})?)\s+instead\s+of\s+\$\s?[\d,]+/i)
    || t.match(/(?:USD\s*|US)?\$\s?([\d,]{2,9}(?:\.\d{2})?)\s+instead\s+of\s+\$\s?[\d,]+[^.?!\n]{0,60}invoice/i);
  return m ? num(m[1]) : 0;
}
// When the PM may do it without Harsh: only lowering the fee, to at least half of it (a raise or a big cut asks first). Pure.
export const revisionSafe = (amount, fee) => amount > 0 && fee > 0 && amount < fee && amount >= fee / 2;

// Heartbeat: a brand's newest email on an invoiced deal asks for the invoice at another amount
export async function brandInvoiceRevisions({ say = async () => {} } = {}) {
  const { openDeals, claimOnce } = await import('./briefs.js');
  const deals = (await openDeals({ withClosed: true }).catch(() => [])).filter((d) => d.stripeInvoices && !['Paid', 'Lost'].includes(d.stage) && d.lastBrand && Date.now() - Date.parse(String(d.lastBrand).replace(' ', 'T')) < 7 * 864e5);
  const out = [];
  const { readTranscript } = await import('./memory.js');
  for (const deal of deals) {
    const tr = await readTranscript(deal.id, 6000).catch(() => '');
    const blocks = tr.split(/\n(?=📨 )/);
    const last = [...blocks].reverse().find((b) => /^📨 [^·]+· brand/.test(b.trim()));
    if (!last) continue;
    const amount = invoiceRevision(last);
    if (!amount || amount === Number(deal.finalRate)) continue;
    const key = `Invoice revise · ${deal.id} · ${amount} · ${last.slice(3, 23)}`;
    if (!await claimOnce(key, 24 * 30).catch(() => false)) continue;
    const fee = Number(deal.finalRate);
    if (!revisionSafe(amount, fee)) {
      await setDeal(deal.id, { 'Next Action': { rich_text: rt(`Needs you: ${deal.brand} asked for the invoice at $${amount} (fee on the deal is $${fee}). Change Final Rate and tick Reissue Invoice if you agree`) } }).catch(() => {});
      await say(`🧾 **${deal.brand} × ${deal.creator}** asked for the invoice at $${amount} instead of $${fee}. That's more than I change on my own: update Final Rate and tick Reissue Invoice if you agree. ${deal.url || ''}`).catch(() => {});
      out.push(`${deal.brand} × ${deal.creator}: revision to $${amount} handed to Harsh`);
      continue;
    }
    await setDeal(deal.id, { 'Final Rate USD': { number: amount }, 'Payment Terms': { rich_text: rt(`${deal.paymentTerms || ''}\n${todayIST()}: brand asked for the invoice at $${amount} instead of $${fee}; reissued at $${amount}.`.trim()) } });
    out.push(await reissueDeal({ id: deal.id }, { say, auto: true, revisedFrom: fee }));
  }
  return out;
}
