// Fixed replies for the brand messages that keep coming back (Harsh, Nov 17): "thanks for the script, it's with the
// client for review", "when can we expect the video?", "any update on the revised cut?". Each one has a set answer with
// set timings (script 2-3 working days after the brief, first draft 3-4 after script approval, revised cut 1-2 after
// feedback), sent by the PM on its own in the brand's thread.
// The wording lives in the Notion table "Reply Templates" (under Brand Deals Automation System) so the team can edit it without code;
// the copies below are the fallback when the table can't be read, and the starting rows of the table.
// Safety: a template only goes when the brand's whole message is that one thing, the deal is at the right stage, the
// brand's own deadline isn't sooner than what the template promises, and the same template hasn't already gone in that
// thread in the last 3 days (a second chase goes to Harsh instead, so a brand never gets the same line twice).
import { notion, plain } from './notion.js';
import { STAGES, stageBefore } from './outbox.js';

export const TEMPLATES_DS = process.env.REPLY_TEMPLATES_DS || '41b508e9-9dda-81dd-8d24-000b2c975ad4';
const rt = (s) => [{ type: 'text', text: { content: String(s || '').slice(0, 1900) } }];

const ASSETS_FALLBACK_BODY = 'Hi {name},\n\nHere {what} for the video:\n\n{assets}\n\nPlease let us know if you\'d like any changes.\n\nBest,\n{creator}\'s Team';
export const ASSETS_FALLBACK = ASSETS_FALLBACK_BODY;
export const BUILT_IN = [
  {
    key: 'script_review_ack',
    when: 'The brand says they got the script and it is with their team or client for review. Nothing else asked.',
    stages: ['Script Sent'],
    days: 0,
    body: 'Hi {name},\n\nThanks for letting us know. We\'ll wait for the feedback, and as soon as the script is approved we\'ll move straight into filming.\n\nBest,\n{creator}\'s Team',
  },
  {
    key: 'script_eta',
    when: 'The brand asks when the script will be ready. The script has not been sent yet. Nothing else asked.',
    stages: ['Price Agreed', 'Signed', 'Brief Received'],
    days: 3,
    body: 'Hi {name},\n\nThanks for checking in. We\'re working on the script now and you\'ll have it within 2 to 3 working days, here in this thread.\n\nBest,\n{creator}\'s Team',
  },
  {
    key: 'video_eta',
    when: 'The brand asks when the video or first draft will be ready. The script is approved and no cut has been sent yet. Nothing else asked.',
    stages: ['Script Approved', 'In Production'],
    days: 4,
    body: 'Hi {name},\n\nThanks for checking in. The video is in production and you\'ll have the first draft within 3 to 4 working days, which we\'ll share here for your review.\n\nBest,\n{creator}\'s Team',
  },
  {
    key: 'revision_eta',
    when: 'The brand asks when the revised cut will be ready, after they sent feedback on a video we delivered. Nothing else asked.',
    stages: ['Submitted', 'In Production'],
    days: 2,
    body: 'Hi {name},\n\nThanks for following up. Our editor is working through your feedback and you\'ll have the revised cut within 1 to 2 working days.\n\nBest,\n{creator}\'s Team',
  },
  {
    key: 'script_changes_ack',
    when: 'The brand sent changes or notes on a script we sent (or a new brief for it). Nothing else asked.',
    stages: ['Script Sent', 'Brief Received', 'Script Approved', 'In Production', 'Submitted', 'Approved'],
    days: 3,
    body: 'Hi {name},\n\nThanks for the notes. We\'ve passed them to our writer and you\'ll have the revised script within 2 to 3 working days, here in this thread.\n\nBest,\n{creator}\'s Team',
  },
  {
    // Harsh, Nov 18: when the brand approves the video and says it's good to publish, this goes straight out (no
    // approval), so the invoice can leave together with the live link (Dreamina x Chris)
    key: 'billing_on_approval',
    when: 'The brand approved the final video and says it is good to go or asks us to publish it. Nothing else asked.',
    stages: ['Submitted', 'Approved'],
    days: 0,
    body: 'Hi {name},\n\nThanks for approving the video. We\'ll get it posted as soon as possible and share the live link here.\n\nIn the meantime, could you please send over your company\'s billing details (registered company name, billing email, full address, and VAT or tax ID if you have one)? That way the invoice can go out together with the live link.\n\nBest,\n{creator}\'s Team',
  },
  {
    // Harsh, Dec 16 (Atoms x Lindsay): May sent the billing details before the video was live and got no reply. The PM
    // sends this itself when billing details arrive and there is no live link yet; once the link is on the card the
    // invoice and the link go together on their own
    key: 'billing_details_ack',
    when: 'The brand sent its company / billing details for the invoice and the video is not live yet. Nothing else asked.',
    stages: ['Price Agreed', 'Signed', 'Brief Received', 'Script Sent', 'Script Approved', 'In Production', 'Submitted', 'Approved', 'Posted', 'Paid'],
    days: 0,
    body: 'Hi {name},\n\nThanks for the billing details, we\'ve got them. We\'ll send the invoice here together with the live video link as soon as the video is up.\n\nBest,\n{creator}\'s Team',
  },
  {
    // Harsh, Nov 19 (Luma x Chris): "confirm you're ready to publish and your publishing date" needs no approval. The date
    // is the card's POST DATE; with no date on the card it isn't sent
    key: 'publish_date_confirm',
    when: 'The brand approved the content and asks us to confirm we are ready to publish and/or when it will be published (it may also list posting instructions: CTA, tracking link, bio link, story, tags). Nothing else asked.',
    stages: ['Script Approved', 'In Production', 'Submitted', 'Approved'],
    days: 0,
    body: 'Hi {name},\n\nThanks for the approval. We\'re ready to publish, and it goes live on {post_date}, set up as you listed.\n\nOnce it\'s live we\'ll send the links here in this thread.\n\nBest,\n{creator}\'s Team',
  },
  {
    // Harsh, Dec 22 (KooKo AI x Valeri): the brand approved and asked for the post sooner than the card's POST DATE. The
    // dated reply can't go (the date is Harsh's), and silence is worse: this goes on its own with no date, and Harsh is
    // asked for the posting date. Picked by inbox.js only, never by the reader.
    key: 'publish_instructions_ack',
    when: 'Internal: used by the PM when publish_date_confirm cannot name a date. Never pick this.',
    stages: ['Script Approved', 'In Production', 'Submitted', 'Approved'],
    days: 0,
    internal: true,
    body: 'Hi {name},\n\nThanks for the approval! We have all the posting details you listed, and we\'ll share every post link and the ad codes here in this thread as soon as it\'s live.\n\nBest,\n{creator}\'s Team',
  },
  {
    // Harsh, Nov 24 (Manyfast x Duncan): a plain script approval got no reply at all. The PM sends this itself right after
    // it handles the approval (lib/inbox.js, script_approved), unless the tool-access email is going out in the thread
    key: 'script_approved_ack',
    when: 'The brand approved the script and asks us to go ahead with filming or production. Nothing else asked.',
    // Paid: deals paid upfront stay at Paid through production (Manyfast x Duncan)
    stages: ['Script Approved', 'In Production', 'Paid'],
    days: 0,
    body: 'Hi {name},\n\nThanks for approving the script! We\'re moving into production now, and you\'ll have the first draft within 3 to 4 working days, here in this thread.\n\nBest,\n{creator}\'s Team',
  },
  {
    // Harsh, Nov 26 (AI Inspo x Duncan): "the script is approved, BUT please wait for our confirmation before starting
    // production" got "we're moving into production now". A hold gets this instead, and the card stays where it is.
    key: 'production_hold_ack',
    when: 'The brand approved the script but asks us to wait or postpone production until they confirm. Nothing else asked.',
    stages: ['Brief Received', 'Script Sent', 'Script Approved', 'In Production', 'Paid', 'Signed', 'Price Agreed'],
    days: 0,
    body: 'Hi {name},\n\nThanks for letting us know. We\'ll hold off on filming until you confirm, so just let us know here once everything is ready and we\'ll get started right away.\n\nBest,\n{creator}\'s Team',
  },
  {
    // Harsh, Nov 28 (Manyfast x Duncan): Seungjoo agreed the post date and asked us to share the link once it's up, and
    // nobody answered him. A fixed ack goes instead of silence.
    key: 'share_link_ack',
    when: 'The video is approved or the post date is agreed, and the brand only asks us to share the live link once it is posted. Nothing else asked.',
    stages: ['Approved', 'Submitted', 'In Production', 'Script Approved', 'Signed', 'Price Agreed', 'Paid'],
    days: 0,
    body: 'Hi {name},\n\nSounds good. We\'ll share the live link here as soon as the video is up.\n\nBest,\n{creator}\'s Team',
  },
  {
    // Harsh, Nov 30 (Luma x Lindsay): Upendra said he got the invoice and forwarded it to his team to pay on Net 30, and
    // nobody answered him. A fixed thank-you goes instead of silence; no date is promised, the brand's terms decide it.
    key: 'invoice_received_ack',
    when: 'The brand confirms it got our invoice (or pay link) and has passed it to its finance or accounts team, or says payment will follow on its terms (Net 15, Net 30, a payment run). The money has not been sent yet. Nothing else asked.',
    stages: ['Invoiced', 'Posted'],
    days: 0,
    body: 'Hi {name},\n\nThanks for confirming and for passing the invoice on to your team. We\'ll look out for the payment, and if your finance team needs anything else from our side, just let us know here.\n\nBest,\n{creator}\'s Team',
  },
  {
    // Harsh, Nov 30 (Manyfast x Chris): "just checking the video is still on track to go live today, please share the
    // link once it's live". Answered from the board card: it only goes when the card is approved (To Post, Ready or
    // Scheduled) and has a POST DATE today or later, and the date said is the card's. Anything else goes to Harsh.
    key: 'post_on_track',
    when: 'The brand asks whether the video is still on track to go live on the agreed date and/or asks us to share the link once it is live. Nothing else asked.',
    // Invoiced: an upfront invoice moves the deal there before the video goes live (Manyfast x Chris)
    stages: ['Approved', 'Submitted', 'In Production', 'Script Approved', 'Paid', 'Invoiced', 'Signed', 'Price Agreed'],
    days: 0,
    body: 'Hi {name},\n\nYes, it\'s on track and goes live on {post_date} as planned. We\'ll share the link here once it\'s up.\n\nBest,\n{creator}\'s Team',
  },
  {
    // Harsh, Dec 3 (Vmake AI x Lindsay): Ana confirmed the signed contract and said the client is still finalizing the
    // brief, and nobody answered her. A fixed thank-you goes instead of silence; no date is promised.
    key: 'brief_pending_ack',
    when: 'The brand confirms it got our signed contract (or says the deal is confirmed) and says its client is still finalizing the brief, which they will share when ready. Nothing else asked.',
    stages: ['Price Agreed', 'Signed', 'Paid', 'Brief Received'],
    days: 0,
    body: 'Hi {name},\n\nThanks for confirming! Sounds good, we\'ll keep an eye out for the brief, and as soon as it\'s in we\'ll start on the script straight away.\n\nBest,\n{creator}\'s Team',
  },
  {
    // Harsh, Dec 4 (Upfluence x Duncan, video 2): "It's approved, so please go ahead and post it", with the posting
    // checklist, got no reply at all. Every video approval now gets this, straight after the PM moves the video to
    // To Post (lib/inbox.js, video_feedback). No date: the posting date is Harsh's. Posted: deals with several videos
    // stay at Posted after the first one goes live
    key: 'video_approved_ack',
    when: 'The brand approved the video draft and tells us to go ahead and post it (it may also list posting instructions: tags, hashtags, tracking link, stories). Nothing else asked.',
    stages: ['Submitted', 'Approved', 'In Production', 'Script Approved', 'Posted', 'Paid', 'Invoiced', 'Signed', 'Price Agreed'],
    days: 0,
    body: 'Hi {name},\n\nThanks for approving the video! We\'ll get it posted with everything you listed and share the live links here as soon as it\'s up.\n\nBest,\n{creator}\'s Team',
  },
  {
    // Harsh, Dec 5 (Luma AI x Lindsay, December brief): a first brief got no reply and the creator had to answer it.
    // Sent by lib/inbox.js straight after the brief is filed (card made, script writer told). No date in it.
    key: 'brief_received_ack',
    when: 'The brand sends the brief (or the campaign brief link) and asks for the script. Nothing else asked.',
    stages: ['Brief Received', 'Inbound', 'Negotiating', 'Price Agreed', 'Signed', 'Paid'],
    days: 0,
    body: 'Hi {name},\n\nThanks for the brief! We\'ll get started on the script and send it over here for your review.\n\nBest,\n{creator}\'s Team',
  },
  {
    // Harsh, Dec 6 (Framia Pro x Duncan, Vera): the brand confirms the agreed terms and says it is taking the proposal
    // to its client, with the brief and contract to follow once approved. Harsh answered by hand; this is his reply.
    key: 'client_review_ack',
    when: 'The brand confirms the agreed terms (or our proposal) and says it is now taking them to its client or brand team for approval, and will send the brief and/or contract once approved. Nothing else asked.',
    stages: ['Inbound', 'Negotiating', 'Price Agreed', 'Signed'],
    days: 0,
    body: 'Hi {name},\n\nSounds great, thanks for the update! We\'ll keep an eye out for the brief and contract, and as soon as they\'re in we\'ll get started on the script.\n\nBest,\n{creator}\'s Team',
  },
  {
    // Harsh, Dec 6 (Polar x Valeri): "Let me know the best way to send over payment!" got no reply for two days. Sent
    // by lib/inbox.js when we have no billing details yet and the creator invoices through Stripe.
    key: 'payment_how_ack',
    when: 'The brand asks how or where to send the payment, and we have no billing details from them yet. Nothing else asked.',
    stages: ['Submitted', 'Approved', 'Posted', 'Invoiced', 'In Production', 'Script Approved', 'Signed', 'Price Agreed', 'Brief Received'],
    days: 0,
    body: 'Hi {name},\n\nWe\'ll send you an invoice through Stripe with a secure pay link, so your team can pay by bank transfer or card.\n\nTo raise it, could you share your company\'s billing details (registered company name, billing email, full address, and VAT or tax ID if you have one)?\n\nBest,\n{creator}\'s Team',
  },
  {
    // Harsh, Dec 6 (HoneyBook x Chris): Dori sent the MyCo UTM, asked for the link once live and reminded us to send the
    // collab request to MyCo. The PM asked Harsh on WhatsApp instead of answering. No date in it.
    key: 'tracking_link_ack',
    when: 'The brand sends the tracking link, UTM, promo or discount code to use in the post and asks us to share the live link once it is posted; it may also remind us of posting instructions (collab request, accounts to tag, hashtags). Nothing else asked.',
    stages: ['Approved', 'Submitted', 'In Production', 'Script Approved', 'Signed', 'Price Agreed', 'Paid', 'Invoiced', 'Posted', 'Brief Received'],
    days: 0,
    body: 'Hi {name},\n\nThanks for sending the link over! We\'ll use it in the post, take care of everything you mentioned, and share the live link here as soon as it\'s up.\n\nBest,\n{creator}\'s Team',
  },
  {
    key: 'draft_review_ack',
    when: 'The brand says they got the video draft and it is with their team or client for review. Nothing else asked.',
    stages: ['Submitted'],
    days: 0,
    body: 'Hi {name},\n\nThanks for the update. We\'ll wait for the feedback on the video, and if anything needs changing our editor will turn it around within 1 to 2 working days.\n\nBest,\n{creator}\'s Team',
  },
  {
    // Filled by lib/assetsreply.js only ({what} and {assets} come from the video card), never by the plain template step
    key: 'assets_share',
    when: 'The brand asks us for the video\'s title, thumbnail / cover, caption or description. The PM fills them in from the video card and attaches the cover.',
    stages: ['Submitted', 'Approved', 'In Production', 'Posted'],
    days: 0,
    body: ASSETS_FALLBACK_BODY,
  },
];
export const TEMPLATE_KEYS = BUILT_IN.map((t) => t.key);

// The templates in use: the Notion table's rows over the built-in copies (same key). Rows with a new key (added by the
// PM's weekly learning or by the team) are used too, with the stages and timing written on the row.
const STAGE_NAMES = STAGES;
const promisedDays = (s) => { const n = String(s || '').match(/(\d+)\s*(?:to|-|–)?\s*(\d+)?\s*working days/i); return n ? Number(n[2] || n[1]) : 0; };
let cache = null;
export async function loadTemplates({ fresh = false } = {}) {
  if (!fresh && cache && Date.now() - cache.t < 5 * 60e3) return cache.list;
  let rows = [];
  if (TEMPLATES_DS) {
    const r = await notion('POST', `/data_sources/${TEMPLATES_DS}/query`, { page_size: 100 }).catch(() => ({ results: [] }));
    rows = (r.results || []).filter((p) => !p.in_trash).map((p) => ({
      id: p.id, key: plain(p.properties?.Key), when: plain(p.properties?.["When it's used"]), body: plain(p.properties?.Reply),
      active: p.properties?.Active?.checkbox === true, timing: plain(p.properties?.['Timing promised']),
      stages: String(plain(p.properties?.Stages) || '').split(/\s*,\s*/).filter((x) => STAGE_NAMES.includes(x)),
      examples: plain(p.properties?.Examples) || '', previous: plain(p.properties?.['Previous reply']) || '',
    })).filter((x) => x.key);
  }
  const list = BUILT_IN.map((t) => { const row = rows.find((x) => x.key === t.key); return row ? { ...t, id: row.id, body: row.body || t.body, when: row.when || t.when, active: row.active, stages: row.stages.length ? row.stages : t.stages, examples: row.examples, previous: row.previous } : { ...t, active: !TEMPLATES_DS }; });
  for (const row of rows) if (!BUILT_IN.some((t) => t.key === row.key) && !row.key.startsWith('_') && row.stages.length && row.body) list.push({ ...row, days: promisedDays(row.timing) });
  cache = { list, t: Date.now() };
  return list;
}

// The classifier's "template" field, built from the active templates (so a template added in Notion is recognised)
export function templateField(list) {
  const act = (list || []).filter((t) => t.active && !t.internal);
  return {
    type: ['string', 'null'], enum: [...act.map((t) => t.key), null],
    description: `Only for a brand message whose WHOLE point is one of these, with nothing else asked or shared: ${act.map((t) => `${t.key} = ${t.when}`).join('; ')}. null when the message also asks or gives anything else (an invoice, billing, a contract, changes, a question about the creator, a specific deadline to confirm), or is from our side.`,
  };
}

// A mailbox's role word is never a person's name. AI Inspo x Duncan, Nov 23: "Business VivaVideoapp"
// <business@vivavideotech.com> got a fixed reply opening "Hi Business"; Jessie signs every email (rule 68). When the
// From name is a role word, the name she signs with is used. Pure.
const ROLE_WORD = /^(team|info|hello|the|partner|partners|partnerships?|collabs?|collaborations?|marketing|brand|brands|creators?|business|contact|support|sales|media|campaigns?|outreach|admin|official|press|growth|finance|billing|accounts?|hr|ops|operations|studio|agency|noreply|no-reply)$/i;
// The name a person signs with wins over the mailbox's display name: people often write under another name than the
// one on the account (Atoms x Lindsay, Nov 23: "xiaohua su" <may@atoms.dev> signs every email "May", and the fixed reply
// opened "Hi xiaohua", in lower case; rule 68). A display name in lower case is capitalised.
const signedName = (text = '') => {
  const sig = String(text || '').match(/(?:^|\n)[ \t]*(?:[Bb]est|[Tt]hanks|[Rr]egards|[Cc]heers|[Kk]ind [Rr]egards|[Ww]arm [Rr]egards|[Tt]hank [Yy]ou|[Ss]incerely)\b[^\n]{0,10}\n[ \t]*([A-Z][a-z'-]{1,20})[ \t]*(?:\n|$)/);
  // Our own people signing a quoted email are never the brand (Harsh signed the early Joylo emails)
  return sig && !ROLE_WORD.test(sig[1]) && !/^(Harsh|Pratham|Noocap)$/i.test(sig[1]) ? sig[1] : '';
};
const COMPANY_NAME = /\s(media|agency|marketing|studios?|group|labs?|inc\.?|llc|ltd\.?|team|partners|network|digital|creative|global|official|hq)\s*$/i;
export const greetFirstName = (from, text = '') => firstName(from, text);
const firstName = (from, text = '') => {
  const signed = signedName(text);
  if (signed) return signed;
  const disp = (String(from || '').match(/^\s*"?([^"<@]+?)"?\s*</) || [])[1] || '';
  const first = disp.trim().split(/\s+/)[0] || '';
  // A company's mailbox name is not a person: "Katlas Media" <outreach@katlasmedia.com> got "Hi Katlas" on the
  // payment thanks though Kepan signs every email (system check, Dreamina x Chris, Nov 28; rule 68)
  if (COMPANY_NAME.test(disp)) return '';
  if (/^[A-Za-z][a-z]{1,14}$/.test(first) && !ROLE_WORD.test(first)) return first[0].toUpperCase() + first.slice(1);
  const local = (String(from || '').match(/([\w.+-]+)@/) || [])[1] || '';
  const l = local.split(/[._-]/)[0];
  if (/^[a-z]{3,12}$/i.test(l) && !ROLE_WORD.test(l)) return l[0].toUpperCase() + l.slice(1).toLowerCase();
  return '';
};

// The post date the team set on the deal's video card (POST DATE), as "Saturday, November 21". Only this date, never a
// guess: a template that needs it is not sent when the card has none.
// A POST DATE that has already passed is stale (the brand held the post, the date was never moved) and is never quoted
// to a brand: the template is not sent and the date goes to Harsh (bug hunter, ElevenLabs x Duncan, Nov 24: Yulia's
// approval on Nov 24 got "it goes live on Wednesday, October 28" from a card dated Oct 28 that sat on hold). Pure.
export const usablePostDay = (day, today = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10)) =>
  day && String(day).slice(0, 10) >= String(today).slice(0, 10) ? String(day).slice(0, 10) : '';
// The board card is approved and waiting to go live (10- To Post, 11- Ready, Scheduled). Pure on the status name.
export const cardReadyToPost = (status) => /^(10-|11-)|scheduled|to post|ready/i.test(String(status || '').trim());
export async function cardStatus(deal) {
  const id = (String(deal?.linkedVideo || '').match(/([0-9a-f]{32})(?:\?|$)/i) || [])[1];
  if (!id) return '';
  try {
    const page = await notion('GET', `/pages/${id}`);
    const sp = Object.entries(page.properties || {}).find(([n, v]) => /^status$/i.test(n.trim()) && (v.select || v.status));
    return sp ? (sp[1].select || sp[1].status).name || '' : '';
  } catch { return ''; }
}
export async function cardPostDate(deal, { iso = false } = {}) {
  const id = (String(deal?.linkedVideo || '').match(/([0-9a-f]{32})(?:\?|$)/i) || [])[1];
  if (!id) return '';
  try {
    const page = await notion('GET', `/pages/${id}`);
    const dp = Object.entries(page.properties || {}).find(([n, v]) => v.type === 'date' && /post/i.test(n) && !/posted/i.test(n));
    const day = usablePostDay(dp?.[1]?.date?.start);
    return day ? (iso ? day : fmtDay(day)) : '';
  } catch { return ''; }
}
// The last day the brand wants the video live, from its own words ("we hope you can post the video today or tomorrow",
// "please post it today", "as soon as possible"), as YYYY-MM-DD, or '' when it names no such window. KooKo AI x Valeri,
// Dec 21: Sophia asked for the post "today or tomorrow" and publish_date_confirm drafted "it goes live on Wednesday,
// December 30" from a card date she never agreed; the send check held it and the night check rejected it (rules 102,
// 105). sentDay: the email's day on the brand's side (YYYY-MM-DD). Pure.
export function brandWantsLiveBy(text, sentDay) {
  const t = String(text || '').replace(/\s+/g, ' ');
  const base = Date.parse(`${String(sentDay || '').slice(0, 10)}T00:00:00Z`);
  if (!Number.isFinite(base)) return '';
  const day = (n) => new Date(base + n * 864e5).toISOString().slice(0, 10);
  if (!/\b(?:post|publish|go(?:es|ing)? live|upload|live)\w*\b/i.test(t)) return '';
  if (/\b(?:today or (?:latest |at the latest )?tomorrow|by tomorrow|latest tomorrow|within (?:24|48) hours|as soon as possible|asap)\b/i.test(t)) return day(/48/.test(t) ? 2 : 1);
  if (/\b(?:post|publish)\w*\s+(?:it\s+|the video\s+)?today\b/i.test(t)) return day(0);
  if (/\b(?:this week|by (?:the )?end of (?:the |this )?week)\b/i.test(t)) { const wd = new Date(base).getUTCDay(); return day((7 - wd) % 7); }
  return '';
}
export const fmtDay = (iso) => new Date(`${String(iso).slice(0, 10)}T12:00:00Z`).toLocaleDateString('en-US', { weekday: 'long', month: 'long', day: 'numeric', timeZone: 'UTC' });

export function fillTemplate(body, { from, deal, postDate = '', text = '' }) {
  // Never greet our own creator in an email to the brand (Renoise x Chris, Dec 7: "Hi Chris" to Helen; rule 68)
  const raw = firstName(from, text);
  const name = raw && deal?.creator && String(deal.creator).split(/\s+/)[0].toLowerCase() === raw.toLowerCase() ? '' : raw;
  return String(body)
    .replace(/\{post_date\}/g, postDate)
    .replace(/Hi \{name\},/g, name ? `Hi ${name},` : 'Hi there,')
    .replace(/\{name\}/g, name || 'there')
    .replace(/\{creator\}/g, deal?.creator || 'NOOCAP')
    .replace(/\{brand\}/g, deal?.brand || '');
}

// A fixed reply never promises a script that already went. The contract_ack row says "we'll share the script with you
// here in this thread", which is right before the script and wrong after it (Topview AI x Lindsay, Nov 22: Su Wern sent
// the corrected agreement a day after approving our script and was told we would share the script; the deal's memory
// then said we owe the script). Once the deal has a Script Sent Date or is at Script Sent or later, the script clause
// is cut ("..., and we'll share the script ..." or a whole sentence about sharing/sending the script). Pure.
export function dropSentScriptPromise(body, deal = {}) {
  const at = STAGES.indexOf(deal?.stage);
  const done = !!deal?.scriptSent || (at >= 0 && at >= STAGES.indexOf('Script Sent'));
  if (!done) return String(body);
  return String(body)
    .replace(/,?\s+and\s+we(?:'|’)ll\s+(?:share|send)\s+(?:you\s+)?the\s+script[^.\n]*\./gi, '.')
    .replace(/[ \t]*\bWe(?:'|’)ll\s+(?:share|send)\s+(?:you\s+)?the\s+script[^.\n]*\.[ \t]*/g, '')
    .replace(/\n{3,}/g, '\n\n');
}

// The payment thank-you names the payment it is for. One thread often carries two payments (an October and a November
// campaign), and the bare "Thank you, we've received the payment." was word for word our earlier thank-you, so the
// repeat guard held it for Harsh and the brand got nothing (Dreamina x Chris BD-70, Dec 30: Kepan's INV-016 receipt
// matched our Nov 28 thanks for the $3,000; rule 101, lesson seen 5 times). Adds the amount and the invoice number
// from the deal when it has them, else returns the body unchanged. Pure.
export function namePaymentInThanks(body, deal = {}) {
  const b = String(body || '');
  const n = Number(String(deal?.invoiceAmount ?? deal?.finalRate ?? '').replace(/[^\d.]/g, ''));
  const amount = n > 0 ? `$${n.toLocaleString('en-US', { maximumFractionDigits: 2 })}` : '';
  const inv = String(deal?.invoiceNumber || '').trim();
  if (!amount && !inv) return b;
  const what = `${amount ? ` of ${amount}` : ''}${inv ? ` for ${inv}` : ''}`;
  return b.replace(/\b(received (?:the|your) payment)(?! of| for)\b/i, (m) => `${m}${what}`);
}

// Working days from today (India date), Mon-Fri
export function addWorkingDays(from, n) {
  const d = new Date(`${String(from).slice(0, 10)}T00:00:00Z`);
  let left = n;
  while (left > 0) { d.setUTCDate(d.getUTCDate() + 1); if (d.getUTCDay() % 6) left--; }
  return d.toISOString().slice(0, 10);
}

// Can this template go for this deal now? Pure. Returns '' when it can, or why not.
// Timing promises. Once one went in a thread and nothing it promised has been sent since, a brand chasing it gets a
// date from Harsh, never the same "2 to 3 working days" again (Atoms x Lindsay, Nov 23: the Nov 19 script_changes_ack
// promised the revised script in 2 to 3 working days; when May chased on Nov 23 the script_eta template promised
// another 2 to 3 working days; lesson "A brand chasing a promised posting gets a time from Harsh").
export const ETA_KEYS = new Set(['script_eta', 'video_eta', 'revision_eta', 'script_changes_ack', 'video_changes_ack']);
// rows: outbox rows of the thread as { why, status, kind, created }. Returns the ISO day of an open promise, or ''. Pure.
export function openEtaPromise(rows = []) {
  const sent = rows.filter((r) => r.status === 'Sent').sort((a, b) => String(a.created).localeCompare(String(b.created)));
  let open = '';
  for (const r of sent) {
    const k = (String(r.why || '').match(/\[template:([a-z_]+)\]/) || [])[1];
    if (k && ETA_KEYS.has(k)) open = String(r.created || '').slice(0, 10) || 'earlier';
    else if (open && /^(Script|Draft video)$/.test(r.kind || '')) open = '';
  }
  return open;
}
// A timing promise our side wrote BY HAND (no outbox row, so openEtaPromise can't see it), read from the deal's 📨
// conversation: the newest email of ours that names when the work comes ("you can expect the first draft by Friday or
// Saturday", "you'll have it within 3 to 4 working days", "ready by next week"), with no delivery of ours after it (an
// attachment or a cut/script link). Returns its ISO day, or ''. Pure.
// System check Dec 2 (SpeakOn AI x Chris): on Nov 25 Chris's team promised Cassie the first draft "by Friday or
// Saturday" by hand; when she chased on Dec 2 the video_eta template went out with a fresh "within 3 to 4 working
// days" (rule 76: a brand chasing a timing we already promised gets a date from Harsh, never a new made-up one).
const HAND_ETA = /\b(you(?:'|’)ll have (?:it|the|your)|you can expect|we(?:'|’)ll (?:have|send|share) (?:it|the|your)[^.\n]{0,60}\b(?:by|within|in)\b|(?:will|should) be ready|ready by|within \d+\s*(?:to|-|or)\s*\d+\s*(?:working\s+|business\s+)?days|by (?:the end of )?(?:monday|tuesday|wednesday|thursday|friday|saturday|sunday|tomorrow|next week|this week|end of (?:the )?(?:day|week)))\b/i;
const OUR_DELIVERY = /(\[attached:|https?:\/\/(?:f\.io|[\w.]*frame\.io|drive\.google\.com|docs\.google\.com|youtu\.?be|(?:www\.)?youtube\.com|(?:www\.)?instagram\.com|(?:www\.)?tiktok\.com)|\bhere(?:'|’)s the (?:revised |first |final |updated )?(?:cut|draft|video|script)\b)/i;
export function handEtaPromise(transcript) {
  let open = '';
  for (const b of String(transcript || '').split(/(?=^📨 )/m)) {
    const m = b.match(/^📨 (\d{4}-\d{2}-\d{2}) · (?:us \(NOOCAP\)|[A-Za-z]+'s team) ·[^\n]*\n([\s\S]*)$/);
    if (!m) continue;
    const body = m[2].replace(/\s+/g, ' ');
    if (OUR_DELIVERY.test(body)) { open = ''; continue; }
    if (HAND_ETA.test(body)) open = m[1];
  }
  return open;
}
export async function etaPromised(OUTBOX_DS, threadId) {
  if (!threadId) return '';
  const r = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 30, filter: { and: [
    { property: 'Gmail Thread ID', rich_text: { equals: threadId } },
    { timestamp: 'created_time', created_time: { on_or_after: new Date(Date.now() - 14 * 864e5).toISOString() } },
  ] } }).catch(() => ({ results: [] }));
  const txt = (p) => (p?.rich_text || p?.title || []).map((x) => x.plain_text || '').join('');
  return openEtaPromise((r.results || []).map((p) => ({ why: txt(p.properties?.Why), status: p.properties?.Status?.select?.name, kind: p.properties?.Kind?.select?.name, created: p.created_time })));
}

// The status acknowledgement that fits a stage, when the brand only gives an update ("the script is with our client,
// we'll get back to you"). Used when the reader named a template the stage doesn't allow (Holo AI x Chris, Nov 25: it
// picked contract_ack at Script Sent, was blocked, and Mateo got no reply). Pure.
export const STATUS_ACKS = new Set(['script_review_ack', 'draft_review_ack']);
export function statusAckFor(stage) {
  return { 'Script Sent': 'script_review_ack', Submitted: 'draft_review_ack' }[String(stage || '')] || null;
}
// System check Dec 9 (SpeakOn AI x Chris): the revised cut of video 2 went to Cassie at 04:15 UTC; at 06:01 she asked for
// the thumbnail and cover title, and the PM auto-sent revision_eta ("our editor is working through your feedback, you'll
// have the revised cut within 1 to 2 working days") about a cut she already had. A "when is the cut coming" reply is only
// true while no cut has gone since the brand's last changes: video_eta once any cut went, revision_eta once a cut went
// after our last changes acknowledgement. Returns the date the cut went ('' when the reply still fits). Pure.
export function cutAlreadyDelivered(rows = [], key) {
  if (key !== 'revision_eta' && key !== 'video_eta') return '';
  const sent = [...rows].filter((r) => r && r.status === 'Sent').sort((a, b) => String(a.created).localeCompare(String(b.created)));
  const cuts = sent.filter((r) => r.kind === 'Draft video');
  if (!cuts.length) return '';
  const lastCut = String(cuts[cuts.length - 1].created || '');
  if (key === 'video_eta') return lastCut.slice(0, 10);
  const acks = sent.filter((r) => /\[template:(?:video_changes_ack|revision_eta)\]/.test(String(r.why || '')));
  const lastAck = acks.length ? String(acks[acks.length - 1].created || '') : '';
  return lastAck && lastCut > lastAck ? lastCut.slice(0, 10) : '';
}
export async function cutDeliveredIn(OUTBOX_DS, threadId, key) {
  if (!threadId || (key !== 'revision_eta' && key !== 'video_eta')) return '';
  const r = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 50, filter: { and: [
    { property: 'Gmail Thread ID', rich_text: { equals: threadId } },
    { timestamp: 'created_time', created_time: { on_or_after: new Date(Date.now() - 21 * 864e5).toISOString() } },
  ] } }).catch(() => ({ results: [] }));
  const txt = (p) => (p?.rich_text || p?.title || []).map((x) => x.plain_text || '').join('');
  return cutAlreadyDelivered((r.results || []).map((p) => ({ why: txt(p.properties?.Why), status: p.properties?.Status?.select?.name, kind: p.properties?.Kind?.select?.name, created: p.created_time })), key);
}

// Rule 110 (Squarespace x Duncan, Dec 18 23:31 UTC): Gabbie's "approved with the Claude Code text blurred, upload and
// schedule by EOD today" got video_changes_ack ("revised cut within 1 to 2 working days"); only the send check held it.
// An approval that asks for one small fix by a same-day deadline gets no changes ack at all: the fix and the deadline go
// to the editor in the brand's own words, and the brand hears back only with what it asked for. Pure.
const SAME_DAY_RE = /\b(?:EOD|COB|end of (?:the )?(?:business )?day|today|tonight|this (?:afternoon|evening))\b/i;
const APPROVED_RE = /\b(?:approved?|approves|good to go|green ?light|looks? great|all good)\b/i;
export function sameDayApprovalFix(text = '', x = {}) {
  const t = String(text || '');
  if (!SAME_DAY_RE.test(t)) return false;
  return !!(x && (x.approved_after_changes || x.video_approved)) || APPROVED_RE.test(t);
}

// Rule 128 (Renoise x Chris, Dec 28): Helen's last two fixes came at 02:26 UTC on the agreed Dec 28 go-live day and the
// auto-sent video_changes_ack promised the revised cut "within 1 to 2 working days", moving the date in our own words.
// When the card's POST DATE (the agreed go-live) is today or tomorrow, a changes ack or revision ETA with a delivery time
// never goes: the fixes reach the editor with that date as the deadline and Harsh decides whether the date holds. The
// reason starts with GO_LIVE_HOLD so callers can ask Harsh once. Pure (goLive and today are YYYY-MM-DD).
export const GO_LIVE_ACKS = new Set(['video_changes_ack', 'revision_eta']);
export const GO_LIVE_HOLD = 'the agreed go-live';
export function goLiveTooSoon(key, goLive, today) {
  if (!GO_LIVE_ACKS.has(key) || !goLive || !today) return '';
  const g = String(goLive).slice(0, 10); const d = String(today).slice(0, 10);
  const next = new Date(Date.parse(`${d}T00:00:00Z`) + 864e5).toISOString().slice(0, 10);
  if (g < d || g > next) return '';
  return `${GO_LIVE_HOLD} (${g}) is ${g === d ? 'today' : 'tomorrow'}, so no "1 to 2 working days" promise: the fixes go to the editor with that deadline and Harsh decides whether the date holds (rule 128)`;
}

export function templateBlock(t, { stage, deadline, today, sentRecently, etaPromised = '', cutDelivered = '', goLive = '' }) {
  if (!t || !t.active) return 'no active template';
  { const g = goLiveTooSoon(t.key, goLive, today); if (g) return g; }
  if (cutDelivered && (t.key === 'revision_eta' || t.key === 'video_eta')) return `the cut already went to the brand on ${cutDelivered}, so a "you'll have the cut in a few days" reply would be false: what they ask now goes to the team or Harsh`;
  if (etaPromised && ETA_KEYS.has(t.key) && t.key !== 'script_changes_ack' && t.key !== 'video_changes_ack') return `we already promised a time in this thread (${etaPromised}) and the brand is chasing it: the date is Harsh's`;
  if (!t.stages.includes(stage)) return `deal is at ${stage || 'an unknown stage'}, the template is for ${t.stages.join(' / ')}`;
  // Bug hunter Nov 27 (CapCut x Lindsay): a deadline that has already passed is left over from an earlier round (the
  // deal kept Nov 22 from round 1), so it no longer says when the brand needs this round. It blocked the round 2
  // video_changes_ack and the brand's notes went unacknowledged (Harsh: every round gets its fixed acknowledgement).
  const dl = deadline ? String(deadline).slice(0, 10) : '';
  // Harsh, Dec 10 (PromoCut x Brad): once the notes are with the editor or the script writer, the brand always gets the
  // saved acknowledgement, even when its deadline is close. The tight deadline blocked Nicole's and she got no reply.
  const CHANGES_ACKS = ['video_changes_ack', 'script_changes_ack'];
  if (!CHANGES_ACKS.includes(t.key) && t.days && dl && (!today || dl >= String(today).slice(0, 10)) && dl < addWorkingDays(today, t.days)) return `the brand's deadline (${dl}) is sooner than the template promises`;
  // Only a reply that really went says "already went": callers treat that as done (the Invoices step stamps Billing
  // Request Sent on it). A copy still waiting in Approvals, or one Harsh rejected, blocks a second copy but is not sent
  // (Emergent x Chris and CapCut x Chris, Nov 18: held billing asks were stamped as asked, bug hunter)
  if (sentRecently === 'waiting') return 'the same reply is already waiting in Approvals (or was rejected) in this thread in the last 3 days';
  if (sentRecently) return 'the same reply already went in this thread in the last 3 days';
  return '';
}

// Has this template already gone in this thread in the last 3 days, in this round? 'sent' when one went, 'waiting' when
// the only copies are still in Approvals or were rejected, false when there is none.
// A round ends when we send something new in the thread (the revised cut, a script, any email that isn't this fixed
// reply): a copy from before that answered the last round, not this one. Topview AI x Lindsay, Nov 25: the round 1
// "we'll fix it" went at 08:36 UTC, the revised cut at 16:29, round 2 notes at 16:39 got no reply because the round 1
// copy was "already sent in the last 3 days" (Harsh: "I can't keep saying this again and again").
export function sameRoundCopy(rows = [], key) {
  const tag = `[template:${key}]`;
  const sorted = [...rows].sort((a, b) => String(a.created).localeCompare(String(b.created)));
  let copy = null;
  for (const r of sorted) {
    if (String(r.why || '').includes(tag)) { copy = r; continue; }
    if (copy && r.status === 'Sent') copy = null; // we sent something new after it: a new round
  }
  if (!copy) return false;
  return sorted.some((r) => String(r.why || '').includes(tag) && r.status === 'Sent' && String(r.created) >= String(copy.created)) ? 'sent' : 'waiting';
}
// since: the time of the brand email being answered. An acknowledgement (*_ack: "thanks, we'll fix it", "thanks, we'll
// film") answers one brand email, so a copy written before that email answered an earlier one and never blocks this
// one, even when the revised cut went by hand and left no Sent row to end the round (Weglot x Lindsay Nov 23, Topview AI
// x Lindsay Nov 25: round 2 notes got no reply). Chases (*_eta) keep the 3-day rule: a second chase goes to Harsh.
// A change ack answers one brand email, but a burst of brand emails minutes apart (a second note, a correction, the
// same email landing twice) is one conversation and gets one ack: a copy sent up to 2 hours before the email being
// answered still counts while nothing new of ours went in between (sameRoundCopy ends the round on any other Sent row).
// Atoms x Lindsay, Nov 27: May wrote at 03:39 and 03:40 UTC and got script_changes_ack twice, at 03:40 and 03:43,
// the second one promising a revised script her 03:40 email said she no longer needed to see (morning check).
export const ACK_BURST_MS = 2 * 36e5;
export function keepAckCopy(row, key, since) {
  if (!String(row.why || '').includes(`[template:${key}]`)) return true;
  return String(row.created) >= new Date(new Date(since).getTime() - ACK_BURST_MS).toISOString();
}
export async function sentRecently(OUTBOX_DS, threadId, key, { since = '' } = {}) {
  if (!threadId) return false;
  const r = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 50, filter: { and: [
    { property: 'Gmail Thread ID', rich_text: { equals: threadId } },
    { timestamp: 'created_time', created_time: { on_or_after: new Date(Date.now() - 3 * 864e5).toISOString() } },
  ] } }).catch(() => ({ results: [] }));
  const txt = (p) => (p?.rich_text || p?.title || []).map((x) => x.plain_text || '').join('');
  let rows = (r.results || []).map((p) => ({ why: txt(p.properties?.Why), status: p.properties?.Status?.select?.name, created: p.created_time }));
  // A status acknowledgement ("thanks, we'll wait for the feedback") answers the brand's status update once per round,
  // never once per email: a 👍, a "please wait a little longer" or the same email landing again in the creator's inbox
  // gets no second copy while nothing new of ours went in between (Luma AI x Lindsay, Nov 26: draft_review_ack went
  // to Upendra word for word at 13:10, 15:32 and 16:00 UTC; night check). Change acks keep one copy per brand email.
  if (since && /_ack$/.test(key || '') && !STATUS_ACKS.has(key)) rows = rows.filter((x) => keepAckCopy(x, key, since));
  return sameRoundCopy(rows, key);
}

export { STAGES, stageBefore, rt };

// ---------- learning from Harsh's own replies (Harsh, Nov 17: "let the second brain keep learning what the replies are") ----------
// 1. An email the PM left unread for Harsh carries a mark in the AGENT LOG ([unread thread:… template:…]).
// 2. When our side then replies in that thread by hand, the reply is saved as an example on the matching template row
//    (or on the "_new" row when no template fitted), in the Examples column.
// 3. Once a week (Sunday) the PM reads the examples: a template whose examples show Harsh says it differently gets its
//    wording updated (the old wording kept in "Previous reply"), and a situation Harsh keeps answering by hand becomes a
//    new template, added switched off for Harsh to tick. One small Haiku call per template with new examples, no more.
const MAX_EX = 1800;
const today = () => new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10);

async function rowFor(key) {
  const list = await loadTemplates({ fresh: true });
  const t = list.find((x) => x.key === key && x.id);
  if (t) return t;
  if (!TEMPLATES_DS) return null;
  const r = await notion('POST', `/data_sources/${TEMPLATES_DS}/query`, { page_size: 1, filter: { property: 'Key', title: { equals: key } } }).catch(() => ({ results: [] }));
  const p = (r.results || [])[0];
  if (p) return { id: p.id, key, examples: plain(p.properties?.Examples) || '' };
  const made = await notion('POST', '/pages', { parent: { data_source_id: TEMPLATES_DS }, properties: { Key: { title: rt(key) }, "When it's used": { rich_text: rt('Brand messages Harsh answered by hand that no template covered yet. The PM learns new templates from these every Sunday.') }, Active: { checkbox: false } } });
  return { id: made.id, key, examples: '' };
}

// Harsh, Dec 6: "AI doesn't have to rework the replies, it can send the saved reply it sent the first time". A reply our
// side sends to an email no fixed reply covered (typed by hand, or an approved draft) becomes a fixed reply at once,
// switched on, so the next email in the same situation gets that wording on its own. Never saved: a reply with a number,
// a date or day, a link, an address, money or payment words (those are about one deal), or one that names the brand.
// Pure.
export function learnable(reply, { brand = '', creator = '' } = {}) {
  const r = String(reply || '').trim();
  if (r.length < 15 || r.length > 700) return false;
  if (/\d/.test(r)) return false;
  if (/https?:\/\/|www\.|@[\w-]+\./i.test(r)) return false;
  if (/\b(today|tomorrow|tonight|yesterday|monday|tuesday|wednesday|thursday|friday|saturday|sunday|next week|this week|end of (the )?(day|week|month)|january|february|march|april|june|july|august|september|october|november|december)\b/i.test(r)) return false;
  if (/[$€£₹]|\b(usd|eur|gbp|inr|invoice|payment|pay|paid|bank|iban|swift|routing|account number|paypal|wire|rate|fee|price|budget|discount)\b/i.test(r)) return false;
  if (/\b(attached|attachment|contract signed|signed copy)\b/i.test(r)) return false;
  const hits = (name) => name && String(name).trim().length > 2 && new RegExp(`\\b${String(name).trim().replace(/[.*+?^${}()|[\]\\]/g, '\\$&')}\\b`, 'i').test(r);
  if (hits(brand)) return false;
  void creator;
  return true;
}

// Greeting and sign-off around the core of a learned reply, the way every template reads
export function wrapReply(core) {
  const c = String(core || '').trim().replace(/^(hi|hey|hello|dear)\b[^\n]*\n+/i, '').replace(/\n+\s*(best|thanks|cheers|regards|best regards|kind regards)[\s\S]*$/i, '').trim();
  return `Hi {name},\n\n${c}\n\nBest,\n{creator}'s Team`;
}

async function saveAsTemplate({ ourText, brandText, deal, row0Key, brandSaid }) {
  if (!learnable(ourText, { brand: deal?.brand, creator: deal?.creator })) return '';
  const list = await loadTemplates({ fresh: true });
  const { claude, HAIKU } = await import('./claude.js');
  const out = await claude({ _job: 'templates', model: HAIKU, max_tokens: 700,
    system: 'You turn one reply our agency sent to a brand into a reusable fixed reply. Keep the wording and tone of the reply exactly, only swap the creator\'s name for {creator} and drop anything that only fits this one deal. Never add promises, dates, numbers or new sentences. Write in plain friendly sentences, never stack three items for rhythm, never write "it\'s not X, it\'s Y", never use dashes.',
    tools: [{ name: 'save', description: 'Save the reply as a fixed reply, or say it is already covered', input_schema: { type: 'object', properties: {
      existing: { type: ['string', 'null'], description: `The key of an existing fixed reply that already covers this exact situation, else null. Existing: ${list.filter((t) => t.active).map((t) => `${t.key} = ${t.when}`).join('; ').slice(0, 6000)}` },
      key: { type: 'string', description: 'snake_case name for the situation, ending in _ack or _reply' },
      when: { type: 'string', description: 'One sentence: the brand message this answers, in general terms (no brand or creator names), ending with "Nothing else asked."' },
      core: { type: 'string', description: 'The reply body without greeting or sign-off, with {creator} for the creator name' },
      reusable: { type: 'boolean', description: 'false if the reply only makes sense for this one deal' },
      stages: { type: 'array', items: { type: 'string', enum: STAGE_NAMES }, description: 'Deal stages where this situation happens' },
    }, required: ['existing', 'key', 'when', 'core', 'reusable', 'stages'] } }],
    tool_choice: { type: 'tool', name: 'save' },
    messages: [{ role: 'user', content: `The brand wrote (latest part first):\n${String(brandText || brandSaid || '').slice(0, 2000)}\n\nOur reply:\n${ourText}\n\nDeal stage: ${deal?.stage || 'unknown'}. Creator: ${deal?.creator || 'unknown'}. Brand: ${deal?.brand || 'unknown'}.` }] });
  const x = (out.content || []).find((c) => c.type === 'tool_use')?.input || {};
  if (x.existing && list.some((t) => t.key === x.existing)) return `covered:${x.existing}`;
  if (!x.reusable) return '';
  const key = String(x.key || '').toLowerCase().replace(/[^a-z0-9_]/g, '_').replace(/_+/g, '_').slice(0, 40);
  const body = wrapReply(String(x.core || '').replace(new RegExp(String(deal?.creator || '\u0000').replace(/[.*+?^${}()|[\]\\]/g, '\\$&'), 'gi'), '{creator}'));
  const stages = (x.stages || []).filter((y) => STAGE_NAMES.includes(y));
  if (!key || list.some((t) => t.key === key) || !templateOk(body) || !learnable(body.replace(/\{(name|creator)\}/g, ''), { brand: deal?.brand }) || !stages.length || !x.when) return '';
  await notion('POST', '/pages', { parent: { data_source_id: TEMPLATES_DS }, properties: {
    Key: { title: rt(key) }, "When it's used": { rich_text: rt(String(x.when).slice(0, 500)) }, Reply: { rich_text: rt(body) },
    Stages: { rich_text: rt(stages.join(', ')) }, Active: { checkbox: true },
    Examples: { rich_text: rt(`--- ${today()} · ${deal?.brand || '?'} × ${deal?.creator || '?'} · learned from our reply\n${String(ourText).slice(0, 600)}`) },
  } });
  cache = null;
  try { const W = await import('./whatsapp.js'); await W.forward(`💬 Saved a new fixed reply from your answer to ${deal?.brand || 'a brand'}: *${key}*\nUsed when: ${x.when}\n\n${body}\n\nIt now goes out on its own when this comes up again. To stop it, untick Active on that row in Notion → Reply Templates.`); } catch { /* best effort */ }
  void row0Key;
  return `saved as new fixed reply ${key}`;
}

export async function learnFromReply({ threadId, ourText, agentLogDs, brandText = '', deal = null }) {
  if (!threadId || !String(ourText || '').trim() || !TEMPLATES_DS) return '';
  const r = await notion('POST', `/data_sources/${agentLogDs}/query`, { page_size: 3, sorts: [{ timestamp: 'created_time', direction: 'descending' }], filter: { and: [
    { property: 'Details', rich_text: { contains: `[unread thread:${threadId} ` } },
    { timestamp: 'created_time', created_time: { on_or_after: new Date(Date.now() - 10 * 864e5).toISOString() } },
  ] } }).catch(() => ({ results: [] }));
  const hit = (r.results || [])[0];
  if (!hit) return '';
  const details = plain(hit.properties?.Details) || '';
  if (details.includes('[learned]')) return '';
  let key = (details.match(/template:([\w-]+)\]/) || [])[1] || 'none';
  const brandSaid = String(plain(hit.properties?.Event) || '').slice(0, 160);
  // No fixed reply fitted: this reply becomes one straight away (else it is kept as an example, as before)
  let saved = '';
  if (key === 'none') {
    try { saved = await saveAsTemplate({ ourText, brandText, deal, brandSaid }); } catch (e) { console.error('save as template', e.message); }
    if (saved.startsWith('covered:')) { key = saved.slice(8); saved = ''; }
  }
  if (saved) {
    await notion('PATCH', `/pages/${hit.id}`, { properties: { Details: { rich_text: rt(`${details} [learned]`) } } }).catch(() => {});
    return saved;
  }
  const row = await rowFor(key === 'none' ? '_new' : key);
  if (!row) return '';
  const ex = `--- ${today()} · ${brandSaid}\n${String(ourText).replace(/\n{3,}/g, '\n\n').trim().slice(0, 600)}`;
  const all = `${ex}\n${row.examples || ''}`.slice(0, MAX_EX);
  await notion('PATCH', `/pages/${row.id}`, { properties: { Examples: { rich_text: rt(all) } } });
  await notion('PATCH', `/pages/${hit.id}`, { properties: { Details: { rich_text: rt(`${details} [learned]`) } } }).catch(() => {});
  return `saved as an example for ${key === 'none' ? 'new templates' : key}`;
}

// Writing rules every template keeps (Harsh's rules, and the placeholders the PM fills in)
export function templateOk(body) {
  const b = String(body || '');
  return /^Hi \{name\},/.test(b) && /\{creator\}'s Team\s*$/.test(b) && b.length < 900 && !/[—–]/.test(b) && !/\b(it's|it is) not\b[^.]{0,60}\b(it's|it is)\b/i.test(b);
}
const exampleCount = (s) => (String(s || '').match(/^--- /gm) || []).length;

export async function improveTemplates({ claude, HAIKU, notify = async () => {} }) {
  if (!TEMPLATES_DS) return [];
  const list = await loadTemplates({ fresh: true });
  const done = [];
  const RULES = 'Write like a friendly agency team member, in short plain sentences joined naturally. Never stack three items in a list for rhythm, never write "it\'s not X, it\'s Y", never chop ideas into short choppy fragments, never use dashes. Keep the placeholders exactly: start with "Hi {name}," and end with "Best,\\n{creator}\'s Team". Never promise a different timing than the current reply unless every example uses the new timing.';
  for (const t of list.filter((x) => x.id && exampleCount(x.examples) >= 2)) {
    const out = await claude({ _job: 'templates', model: HAIKU, max_tokens: 600, system: RULES,
      tools: [{ name: 'update', description: 'Decide whether the template should change', input_schema: { type: 'object', properties: { change: { type: 'boolean' }, reply: { type: 'string' }, why: { type: 'string' } }, required: ['change', 'why'] } }],
      tool_choice: { type: 'tool', name: 'update' },
      messages: [{ role: 'user', content: `A fixed reply our PM sends to brands.\nWhen it is used: ${t.when}\n\nCurrent reply:\n${t.body}\n\nHow Harsh actually answered these messages himself:\n${t.examples}\n\nShould the fixed reply change so it reads more like Harsh's own answers (tone, wording, what it promises)? Only change it if his answers clearly differ. If so, give the full new reply.` }] });
    const x = (out.content || []).find((c) => c.type === 'tool_use')?.input || {};
    const props = { Examples: { rich_text: [] } };
    if (x.change && templateOk(x.reply) && x.reply.trim() !== t.body.trim()) {
      Object.assign(props, { Reply: { rich_text: rt(x.reply.trim()) }, 'Previous reply': { rich_text: rt(t.body) } });
      done.push(`${t.key}: ${String(x.why || '').slice(0, 140)}`);
    }
    await notion('PATCH', `/pages/${t.id}`, { properties: props }).catch(() => {});
  }
  // New templates from situations Harsh keeps answering by hand
  const r = await notion('POST', `/data_sources/${TEMPLATES_DS}/query`, { page_size: 1, filter: { property: 'Key', title: { equals: '_new' } } }).catch(() => ({ results: [] }));
  const nw = (r.results || [])[0];
  const nex = nw ? plain(nw.properties?.Examples) || '' : '';
  if (nw && exampleCount(nex) >= 3) {
    const out = await claude({ _job: 'templates', model: HAIKU, max_tokens: 900, system: RULES,
      tools: [{ name: 'propose', description: 'New fixed replies', input_schema: { type: 'object', properties: { templates: { type: 'array', maxItems: 2, items: { type: 'object', properties: { key: { type: 'string', description: 'snake_case' }, when: { type: 'string' }, reply: { type: 'string' }, stages: { type: 'array', items: { type: 'string', enum: STAGES } }, timing: { type: 'string' } }, required: ['key', 'when', 'reply', 'stages'] } } }, required: ['templates'] } }],
      tool_choice: { type: 'tool', name: 'propose' },
      messages: [{ role: 'user', content: `Brand messages Harsh answered by hand, with his answers:\n${nex}\n\nExisting fixed replies: ${list.map((t) => t.key).join(', ')}.\nPropose a new fixed reply only for a situation that appears at least 3 times above, is a single simple question or update, and that no existing fixed reply covers. Otherwise return an empty list.` }] });
    const x = (out.content || []).find((c) => c.type === 'tool_use')?.input || {};
    for (const n of (x.templates || []).slice(0, 2)) {
      const key = String(n.key || '').toLowerCase().replace(/[^a-z0-9_]/g, '_').slice(0, 40);
      if (!key || list.some((t) => t.key === key) || !templateOk(n.reply) || !(n.stages || []).length) continue;
      await notion('POST', '/pages', { parent: { data_source_id: TEMPLATES_DS }, properties: { Key: { title: rt(key) }, "When it's used": { rich_text: rt(n.when) }, Reply: { rich_text: rt(n.reply) }, Stages: { rich_text: rt(n.stages.join(', ')) }, 'Timing promised': { rich_text: rt(n.timing || '') }, Active: { checkbox: false } } }).catch(() => {});
      done.push(`new template ${key} (switched off until you tick Active)`);
    }
    await notion('PATCH', `/pages/${nw.id}`, { properties: { Examples: { rich_text: [] } } }).catch(() => {});
  }
  cache = null;
  if (done.length) await notify(`💬 Reply templates learned from your replies this week:\n${done.map((d) => `• ${d}`).join('\n')}\nCheck them in Notion → Reply Templates.`);
  return done;
}

// Send one fixed reply into a deal's thread by hand (the ?sendtemplate= hook): for a brand message that came in before
// the templates existed. Same stage and once-per-3-days checks as the automatic path.
export async function sendTemplateToDeal(dealId, key, { from = '', since = '', today: day = new Date(Date.now() + 5.5 * 36e5).toISOString().slice(0, 10) } = {}) {
  const { openDeals } = await import('./briefs.js');
  const { createDraft, autoSend, OUTBOX_DS } = await import('./outbox.js');
  const deal = (await openDeals({ withClosed: true })).find((d) => String(d.id).replace(/-/g, '') === String(dealId).replace(/-/g, ''));
  if (!deal) return { sent: false, why: 'deal not found' };
  const t = (await loadTemplates({ fresh: true })).find((y) => y.key === key && y.active);
  const goLive = GO_LIVE_ACKS.has(key) ? await cardPostDate(deal, { iso: true }) : '';
  const block = templateBlock(t, { stage: deal.stage, deadline: deal.deadline, today: day, sentRecently: await sentRecently(OUTBOX_DS, deal.threadId, key, { since }), goLive });
  if (block) return { sent: false, why: block };
  const postDate = /\{post_date\}/.test(t.body) ? await cardPostDate(deal) : '';
  if (/\{post_date\}/.test(t.body) && !postDate) return { sent: false, why: 'no upcoming POST DATE on the video card (none, or it has passed)' };
  const body = fillTemplate(t.body, { from: from || deal.brandEmail, deal, postDate });
  const r = await createDraft({ kind: 'Reply', deal, subject: `Re: ${deal.threadSubject || deal.brand}`, body, video: deal.linkedVideo, notify: false, why: `Fixed reply (sent by hand) [template:${key}]: ${deal.brand} × ${deal.creator}` });
  if (!r?.created || !r.id) return { sent: false, why: r?.reason || 'draft not made' };
  const sent = await autoSend(r.id); if (sent?.held) return { sent: false, why: sent.why };
  return { sent: true, to: deal.brandEmail, deal: `${deal.brand} × ${deal.creator}`, body };
}
