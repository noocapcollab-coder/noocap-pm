// "Send to Brand" on EDIT TRACKER. Harsh checks the cut and switches the row's Status to "Send to Brand"; the PM then
// writes the cut email (Frame.io link included) in the brand's email thread and sends it straight away, with no stop in
// Approvals. On success the row moves to "With Brand" and gets "Sent To Brand At". When it can't send (no deal, no
// brand email, a WhatsApp deal, Gmail refused), the row goes back to "In Review" with the reason in "Brand Send Note"
// and #pm-alerts gets told, so nothing sits on "Send to Brand" looking sent when it wasn't.
//
// n8n's EDIT TRACKER watcher calls /api/tick?cuts=now within about 2 minutes of the switch; the heartbeat runs it
// again every 10 minutes as a backup (only for rows switched more than 3 minutes ago, so the two never race).
import { notion, plain } from './notion.js';
import { DS } from './tools.js';
import { openDeals, discord } from './briefs.js';
import { createDraft, pendingDraft, writeEmail, approveAndSend, autoSend, OUTBOX_DS } from './outbox.js';
import { EDITOR_LOOP_LIVE, openChecklistFor, CHECKLIST_HOLD } from './editorloop.js';
import { readIntake, sameVideoCreator, titleNamesBrand, moveCardToBrandApproval } from './intake.js';

export const SEND_STATUS = 'Send to Brand';
export const SENT_STATUS = 'With Brand';
const CLOSED = ['Posted', 'Invoiced', 'Paid'];
const rt = (s) => [{ type: 'text', text: { content: String(s || '').slice(0, 1900) } }];

// The brand deal a video row belongs to: same creator, the title names the brand. Open deals win over closed ones,
// and when two brands both match ("Zen" and "ZenBusiness") the longer brand name wins.
// The deal whose Linked Video is this row's own video card wins over everything (Dreamina x Chris, Dec 7: three Dreamina
// deals for Chris, two agencies, and the row picked up the finished ViralVibe deal's contacts instead of Katlas's).
const cardId = (u) => (String(u || '').replace(/-/g, '').match(/[0-9a-f]{32}/i) || [''])[0].toLowerCase();
export function pickDealForRow(row, deals) {
  const hits = (deals || []).filter((d) => d && sameVideoCreator(row.creator, d.creator) && titleNamesBrand(row.title, d.brand));
  const vid = cardId(row.videoId);
  const rank = (d) => (vid && cardId(d.linkedVideo) === vid ? 100000 : 0) + (CLOSED.includes(d.stage) ? 0 : 1000) + String(d.brand || '').length;
  return hits.sort((a, b) => rank(b) - rank(a) || String(b.created || '').localeCompare(String(a.created || '')))[0] || null;
}

// Why this row can't be emailed, or null when it can
export function sendBlocker(row, deal) {
  if (!row.frame) return 'No Frame.io link on the row. Add it, then switch to Send to Brand again.';
  if (!deal) return `No brand deal found for "${row.title}" (${row.creator || 'no creator'}). The video title needs the brand's name, and the deal must exist in Brand Deals.`;
  if (deal.channel === 'WhatsApp') return `${deal.brand} is handled on WhatsApp, so no email went out. Pass the link on by hand: ${row.frame}`;
  if (!/@/.test(deal.brandEmail || '')) return `The ${deal.brand} deal has no brand email. Add it on the deal, then switch to Send to Brand again.`;
  return null;
}

// The latest change round: our own stamp per brand round, else the watcher's first-round stamp
export function latestChangeRound(row) {
  const t = [row.changesAt, row.brandChangesAt].filter(Boolean).sort((a, b) => Date.parse(b) - Date.parse(a));
  return t[0] || null;
}

export async function sentCutCount(dealId, frame) {
  const r = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 50, filter: { and: [
    { property: 'Deal', relation: { contains: dealId } }, { property: 'Status', select: { equals: 'Sent' } },
    { property: 'Kind', select: { equals: 'Draft video' } }, { property: 'Body', rich_text: { contains: frame.slice(0, 90) } },
  ] } }).catch(() => ({ results: [] }));
  return (r.results || []).length;
}

// Has this exact link already been emailed to the brand since the last change request?
async function alreadySent(dealId, frame, since) {
  const r = await notion('POST', `/data_sources/${OUTBOX_DS}/query`, { page_size: 1, filter: { and: [
    { property: 'Deal', relation: { contains: dealId } },
    { property: 'Status', select: { equals: 'Sent' } },
    { property: 'Body', rich_text: { contains: frame.slice(0, 90) } },
    ...(since ? [{ timestamp: 'created_time', created_time: { after: new Date(since).toISOString() } }] : []),
  ] } }).catch(() => ({ results: [] }));
  return (r.results || [])[0] || null;
}

async function setRow(id, status, note, sentAt) {
  const properties = { Status: { select: { name: status } }, 'Brand Send Note': { rich_text: rt(note) } };
  if (sentAt) properties['Sent To Brand At'] = { date: { start: sentAt } };
  await notion('PATCH', `/pages/${id}`, { properties });
}

async function tellThread(page, content) {
  // the video's 🎬 thread, or for older videos the "Changes — <title>" thread the editor worked in
  const t = String(plain(page.properties?.['Editor Thread ID']) || plain(page.properties?.['Changes Thread ID']) || '');
  if (!/^\d{15,}$/.test(t)) return;
  try { const E = await import('./editorthreads.js'); await E.postToThread(t, content, { editor: plain(page.properties?.Editor) || '' }); } catch (e) { console.error('thread note failed', e.message); }
}

// What the cut email may say it contains. The email writer reads the deal history, so when a brand asked for "the
// video and the caption" it would happily write "caption included" when there is none (ElevenLabs, 26 Oct). Only
// what is really attached may be mentioned.
export function cutInstructions(caption, revised = false) {
  // Revised rounds: this email delivers the changes, it does not reply to anything else in the thread (Polar, Nov 10)
  // The second check holds any email that leaves the brand's latest question unanswered, so a cut email that was told to
  // "answer nothing else" was always held when the brand had asked something (Tripo 3D x Lindsay, Nov 20: Rajeshwari's
  // account-email question was answered by Harsh on Nov 18, the cut was held 3 times). Answers we already gave are repeated.
  const only = 'This email hands over the cut. If the brand\'s latest message in the thread asks something that our own earlier emails in this thread already answered (for example the email of an account, a code or a link), repeat that answer in one short sentence, word for word as we gave it. Do not raise billing, invoices, payment or dates, never make up an answer we have not given, and never say a cut or version is still coming.';
  const rev = revised ? ' This is the revised cut that already makes the changes the brand asked for: say so in one sentence.' : '';
  return only + rev + ' ' + (caption
    ? 'The post caption is pasted below the email by the system, word for word. Say in one short sentence that the caption is below for their review. Do not write the caption yourself.'
    : 'This email carries only the review link. Do not say or suggest that a caption, script, thumbnail, file or anything else is included or attached.');
}

// A revised cut email must say it IS the revised cut, and nothing else. Polar x Valeri (system check, Nov 10): the
// round-2 cut (music swapped as Ushni asked) went out saying "we'll get you the revised cut for a final check before
// we post" and asked Polar, who pays through Gusto and already had 3 billing reminders, for billing details again.
// The writer had answered the brand's latest email instead of delivering the cut. These are the lines a cut email
// may never carry; when one shows up the plain cut email below is sent instead.
const CUT_PROMISE = /\b(?:we'?ll|we will|i'?ll|i will|will)\b[^.\n]{0,40}\b(?:get|send|share|have|deliver)\b[^.\n]{0,30}\b(?:revised|updated|new|final|edited)\s+(?:cut|version|video|edit|draft)\b/i;
const CUT_OFFTOPIC = /\b(?:billing|invoic\w*|company name|billing address|payment details|paypal|bank details|w-?9)\b/i;
export function cutBodyProblems(body, revised) {
  const t = String(body || '');
  const out = [];
  if (revised && CUT_PROMISE.test(t)) out.push('promises a revised cut later while this email is the revised cut');
  if (CUT_OFFTOPIC.test(t)) out.push('raises billing or invoices, which a cut email never does');
  return out;
}
// "Hi Kepan," from kepan@brand.com; a shared inbox (outreach@, partnerships@) gets "Hi," only
export function greetingFor(email) {
  const l = String(email || '').split('@')[0].split(/[._-]/)[0];
  return /^[a-z]{3,12}$/i.test(l) && !/^(info|hello|team|partner|partners|partnerships|collab|collabs|marketing|brand|brands|creator|creators|influencer|business|contact|support|admin|sales|growth|media|campaigns?|outreach|finance)$/i.test(l) ? `Hi ${l[0].toUpperCase()}${l.slice(1).toLowerCase()},` : 'Hi,';
}
export function plainCutBody(written, frame, creator, revised) {
  const hi = (String(written || '').match(/^\s*((?:Hi|Hello|Hey)\b[^\n,]{0,40},)/i) || [])[1] || 'Hi,';
  const line = revised ? `Here is the revised cut with the changes you asked for: ${frame}` : `Here is the cut for your review: ${frame}`;
  return `${hi}\n\n${line}\n\nBest,\n${creator ? creator + "'s Team" : 'The Team'}`;
}

// The final body: the review link always in it, and the caption (when there is one) word for word above the signature
export function cutBody(text, frame, caption) {
  let body = String(text || '');
  const add = (block) => {
    const m = body.match(/\n(Best|Thanks|Regards|Cheers)[\s\S]*$/i);
    body = m ? body.slice(0, m.index) + `\n\n${block}` + m[0] : body + `\n\n${block}`;
  };
  if (!body.includes(frame)) add(`Review link: ${frame}`);
  if (caption && !body.includes(caption)) add(`Post caption:\n${caption}`);
  return body;
}

// Which video of a deal a row is: "CapCut × Lindsay (2)" → 2, "UPFLUENCE × DUNCAN 2" → 2, no number → 1
export function videoNumber(title) {
  const m = String(title || '').match(/(?:\(\s*(\d{1,2})\s*\)|#\s*(\d{1,2})|\b(?:video|reel|part|v)\s*(\d{1,2})|\s(\d{1,2}))\s*$/i);
  return m ? Number(m[1] || m[2] || m[3] || m[4]) : 1;
}
const ORD = ['zero', 'first', 'second', 'third', 'fourth', 'fifth', 'sixth'];
// The cut email names another video than this one ("the first video" for video 2: CapCut x Lindsay, Nov 24)
export function wrongVideoNamed(body, n) {
  const t = String(body || '');
  for (let k = 1; k < ORD.length; k++) if (k !== n && new RegExp(`\\b(${ORD[k]}|${k}(st|nd|rd|th))\\s+(video|cut|reel|one)\\b|\\bvideo\\s*#?${k}\\b`, 'i').test(t)) return true;
  return false;
}
// Several cuts of one deal switched together go in ONE email, each link named by its video (Harsh, Nov 24: CapCut x
// Lindsay 1 and 2 went as two emails 3 seconds apart, and video 2 was called "the first video"). Fixed text, no AI.
export function groupCutBody(greeting, rows, creator) {
  const lines = rows.slice().sort((a, b) => videoNumber(a.title) - videoNumber(b.title)).map((r) => `Video ${videoNumber(r.title)}: ${r.frame}`);
  return `${greeting}\n\nHere are the cuts for your review:\n\n${lines.join('\n')}\n\nPlease let us know if you approve them or if you have feedback on either one.\n\nBest,\n${creator ? creator + "'s Team" : 'The Team'}`;
}

const SETTLE_MS = 60 * 1000;

// The deal's contact as it is right now (the list of deals can lag behind an edit made a moment ago)
async function freshDeal(deal) {
  const p = await notion('GET', `/pages/${deal.id}`).catch(() => null);
  if (!p) return deal;
  const get = (n) => plain(p.properties?.[n]);
  return { ...deal, brandEmail: get('Brand Email') || deal.brandEmail, threadCc: get('Thread CC') || deal.threadCc, channel: get('Channel') || deal.channel, stage: get('Deal Stage') || deal.stage, memory: get('Deal Memory') || deal.memory };
}

// Writes the email, makes sure the link is in it, and sends it. Returns the address it went to.
// System check Nov 14 (PromoCut x Brad): Revisions also counts changes Harsh asked for before the brand ever saw the
// cut, so Nicole's very first cut went out as "the revised cut, incorporating the changes you asked for" though she
// had asked for none. It is a revised cut for the BRAND only when the brand already had a cut (Sent To Brand At).
export function brandRevised(row) {
  return (row.revisions || 0) > 0 && !!row.sentBefore;
}

// System check Dec 9 (Fotor x Duncan): the second reader held the round 3 revised cut (it took the cut for a repeat of
// our "passed your notes to the editor" email). The hold told Harsh "📬 draft video email to approve", but the draft
// was then marked Rejected and the row put back on In Review, so there was nothing in Approvals to tap and Zoey's
// revised cut sat unsent. A held cut email now stays in Approvals as Draft ("Needs you"): Harsh's Send there emails it
// and moves the row to With Brand (outbox.js, Draft video). Only a real failure rejects it. Returns the row note, or ''.
export function heldCutError(sent) {
  if (!sent?.held) return '';
  return `held for Harsh: ${String(sent.why || 'second check').slice(0, 400)} The cut email waits in Approvals: tap Send there.`;
}

async function sendCut(row, deal) {
  const round = (row.revisions || 0) + 1;
  const revised = brandRevised(row);
  // An older cut email still waiting in Approvals is replaced, so the brand only ever gets this one
  // (only this video's: another video's revised cut waiting in Approvals is left alone)
  const old = await pendingDraft(deal.id, 'Draft video').catch(() => null);
  const oldBody = old ? (old.properties?.Body?.rich_text || []).map((t) => t.plain_text).join('') : '';
  if (old && (oldBody.includes(row.frame) || (row.title && oldBody.includes(row.title)))) await notion('PATCH', `/pages/${old.id}`, { properties: { Status: { select: { name: 'Rejected' } } } });
  const caption = String(row.caption || '').trim();
  // The cut goes out even with no AI at all (Harsh, Nov 21: "are we able to send the video to brands without Gemini?"):
  // when the writer is down, the fixed cut email is used, greeting the brand contact by first name
  let mail;
  try {
    mail = await writeEmail({ kind: 'Draft video', deal, facts: { frame_io_link: row.frame, video_title: row.title, ...(revised ? { round } : {}), revised, ...(caption ? { post_caption_included_below: true } : {}) }, instructions: cutInstructions(caption, revised) });
  } catch (e) {
    console.error('cut email writer down, fixed text used', e.message);
    mail = { subject: `Re: ${deal.threadSubject || deal.brand}`, body: plainCutBody(greetingFor(deal.brandEmail), row.frame, deal.creator, revised) };
  }
  let written = mail.body;
  if (cutBodyProblems(written, revised).length) written = plainCutBody(written, row.frame, deal.creator, revised);
  // A deal with several videos: the email must name this one right, or it goes in fixed words with its number
  const n = videoNumber(row.title);
  if (row.multi || n > 1) {
    if (wrongVideoNamed(written, n) || !new RegExp(`\\b(video\\s*${n}|${ORD[n]}\\s+(video|cut|reel))\\b`, 'i').test(written)) {
      const hi = (String(written || '').match(/^\s*((?:Hi|Hello|Hey)\b[^\n,]{0,40},)/i) || [])[1] || greetingFor(deal.brandEmail);
      written = `${hi}\n\n${revised ? `Here is the revised cut of video ${n} with the changes you asked for` : `Here is the cut of video ${n} for your review`}: ${row.frame}\n\nPlease let us know if you approve it or if you have any feedback.\n\nBest,\n${deal.creator ? deal.creator + "'s Team" : 'The Team'}`;
    }
  }
  let body = cutBody(written, row.frame, caption);
  // A revised cut never repeats the last cut email's lines, or Gmail hides them behind "•••" (PromoCut x Brad, Dec 12)
  if (revised) {
    try {
      const { freshCutBody } = await import('./repeatguard.js');
      body = freshCutBody(body, await (await import('./memory.js')).readTranscript(deal.id, 60000), row.frame, round);
    } catch (e) { console.error('fresh cut body', e.message); }
  }
  const why = `Harsh switched "${row.title}" to Send to Brand (${round > 1 ? 'revised cut, round ' + round : 'first cut'}).`;
  const d = await createDraft({ kind: 'Draft video', deal, subject: mail.subject, body, video: deal.linkedVideo || row.url, why, notify: false, sameAs: row.frame });
  if (!d.created) throw new Error(d.reason || 'could not write the email');
  let sent;
  try {
    sent = await autoSend(d.id);
  } catch (e) {
    // leave nothing half-done in Approvals: the row goes back to In Review and says why
    await notion('PATCH', `/pages/${d.id}`, { properties: { Status: { select: { name: 'Rejected' } } } }).catch(() => {});
    throw e;
  }
  { const held = heldCutError(sent); if (held) throw new Error(held); }
  try { const { retireRepliesFor } = await import('./outbox.js'); await retireRepliesFor(deal.threadId, d.id); } catch { /* fine */ }
  return deal.brandEmail;
}

async function sendCutGroup(rows, deal) {
  const mailHi = greetingFor(deal.brandEmail);
  const anyRevised = rows.some((r) => brandRevised(r));
  const body = anyRevised
    ? groupCutBody(mailHi, rows, deal.creator).replace('Here are the cuts for your review:', 'Here are the cuts for your review, with the changes you asked for:')
    : groupCutBody(mailHi, rows, deal.creator);
  const why = `Harsh switched ${rows.map((r) => `"${r.title}"`).join(' and ')} to Send to Brand together, so they go in one email.`;
  const d = await createDraft({ kind: 'Draft video', deal, subject: `Re: ${deal.threadSubject || deal.brand}`, body, video: deal.linkedVideo || rows[0].url, why, notify: false, sameAs: rows.map((r) => r.frame).join(' ') });
  if (!d.created) throw new Error(d.reason || 'could not write the email');
  let sent;
  try { sent = await autoSend(d.id); }
  catch (e) { await notion('PATCH', `/pages/${d.id}`, { properties: { Status: { select: { name: 'Rejected' } } } }).catch(() => {}); throw e; }
  { const held = heldCutError(sent); if (held) throw new Error(held); }
  try { const { retireRepliesFor } = await import('./outbox.js'); await retireRepliesFor(deal.threadId, d.id); } catch { /* fine */ }
  return deal.brandEmail;
}

// A revised cut after the BRAND's changes goes straight back to the brand, with no stop at In Review and no email
// for Harsh to approve (Harsh, Nov 5: ZEN UGC 3 sat at In Review two days after Prateek wrote done). The n8n "done"
// listener already sends these rows to Send to Brand; this is the backup for a "done" it missed.
// One row at a time, so a deal with several videos (ZenBusiness: UGC 1, 2, 3) gets each revised cut sent.
// Brand round = the brand's email asked for the changes (Revisions bumped) or the cut was already sent to the brand.
// Only rows finished after BRAND_ROUND_FROM, so older rows sitting at In Review are never emailed out of the blue.
// Notes the send writes when it puts a row back on In Review without emailing the brand (sendBlocker or a held send)
export const SEND_HELD = /^(Not sent:|No Frame\.io link|No brand deal found|The .{1,80} deal has no brand email)/;
export const BRAND_ROUND_FROM = '2026-11-05T12:45:00Z';
// A row's TYPE says what the video is: only SPONSOR videos ever go to a brand. A personal video's changes are Harsh's own
// (EVERY AI AGENT A FIRM NEEDS x Lindsay, Dec 14: TYPE PERSONAL, Harsh's changes done, it was taken for a brand round,
// matched to a WhatsApp brand deal by one word of the title and its link sent to Harsh to pass on to a brand)
export function notForBrand(p) {
  const t = plain(p?.properties?.TYPE) || '';
  return !!t && !/sponsor/i.test(t);
}

export function isBrandRound(p, from = BRAND_ROUND_FROM) {
  const pr = p?.properties || {};
  if (plain(pr.Status) !== 'In Review' || !plain(pr['Frame.io Link'])) return false;
  if (notForBrand(p)) return false;
  // Bug hunter Nov 26 (HoneyBook x Chris): a row the PM itself put back on In Review because the send was held or
  // blocked ("Not sent: held for Harsh ...", "No brand deal found ...") was edited after the brand's change request by
  // that very note, so every heartbeat moved it to Send to Brand again: a new cut draft, a #pm post and a WhatsApp alert
  // each round (16:22, 16:28, 16:38 UTC). Those rows wait for Harsh to switch them to Send to Brand himself.
  if (SEND_HELD.test(String(plain(pr['Brand Send Note']) || ''))) return false;
  const revisions = Number(pr.Revisions?.number || 0);
  const sentBefore = !!pr['Sent To Brand At']?.date?.start;
  if (!revisions && !sentBefore) return false;
  const asked = [pr['Changes Requested At']?.date?.start, pr['Brand Changes At']?.date?.start].filter(Boolean).sort((a, b) => Date.parse(b) - Date.parse(a))[0];
  if (!asked) return false;
  const back = Date.parse(p.last_edited_time || 0);
  return back > Date.parse(asked) && back > Date.parse(from);
}

export async function brandRoundsToSend({ report = { drafts: [], errors: [] } } = {}) {
  const q = (ds) => notion('POST', `/data_sources/${ds}/query`, { page_size: 30, filter: { and: [
    { property: 'Status', select: { equals: 'In Review' } },
    { timestamp: 'last_edited_time', last_edited_time: { after: BRAND_ROUND_FROM } },
  ] } }).then((r) => r.results || []).catch(() => []);
  const rows = [...(await q(DS.tracker)), ...(await q(DS.intake))].filter((p) => isBrandRound(p));
  const moved = [];
  for (const p of rows) {
    await notion('PATCH', `/pages/${p.id}`, { properties: { Status: { select: { name: SEND_STATUS } }, 'Brand Send Note': { rich_text: rt('Brand changes done, sending the revised cut back to the brand.') } } }).catch((e) => report.errors?.push(`Brand round ${p.id}: ${String(e.message).slice(0, 80)}`));
    moved.push(plain(p.properties?.['Video Title']) || p.id);
  }
  return moved;
}

// rowId: only that row (the n8n call). minAgeMin: skip rows switched less than this long ago (the heartbeat backup).
export async function sendCutsToBrands({ rowId, minAgeMin = 0, report = { drafts: [], errors: [] } } = {}) {
  let pages;
  if (rowId) {
    const p = await notion('GET', `/pages/${rowId}`).catch(() => null);
    pages = p && plain(p.properties?.Status) === SEND_STATUS ? [p] : [];
  } else {
    // EDIT TRACKER and Video Intake (older videos still finish there) both have the Send to Brand status
    const q = (ds) => notion('POST', `/data_sources/${ds}/query`, { page_size: 20, filter: { property: 'Status', select: { equals: SEND_STATUS } } }).then((r) => r.results || []).catch(() => []);
    pages = [...(await q(DS.tracker)), ...(await q(DS.intake))].filter((p) => !minAgeMin || Date.now() - Date.parse(p.last_edited_time) >= minAgeMin * 60e3);
  }
  if (!pages.length) return { sent: [], blocked: [] };

  const deals = await openDeals({ withClosed: true }).catch((e) => { throw new Error('Could not read Brand Deals: ' + e.message); });
  const out = { sent: [], blocked: [] };
  const dealOf = (p) => pickDealForRow({ ...readIntake(p), creator: plain(p.properties?.Creator) || '' }, deals);
  // One row's call (n8n fires one per row): its deal's other rows at Send to Brand join it, and only the group's first
  // row (lowest id) sends, so two calls a second apart never send two emails (CapCut x Lindsay 1 and 2, Nov 24)
  if (rowId && pages.length === 1) {
    const d0 = dealOf(pages[0]);
    if (d0 && d0.channel !== 'WhatsApp') {
      const q = (ds) => notion('POST', `/data_sources/${ds}/query`, { page_size: 20, filter: { property: 'Status', select: { equals: SEND_STATUS } } }).then((r) => r.results || []).catch(() => []);
      const sibs = [...(await q(DS.tracker)), ...(await q(DS.intake))].filter((p) => p.id !== pages[0].id && dealOf(p)?.id === d0.id);
      if (sibs.length) {
        const group = [pages[0], ...sibs].sort((a, b) => String(a.id).localeCompare(String(b.id)));
        if (group[0].id !== pages[0].id) return { sent: [], blocked: [], note: 'another row of this deal sends the shared email' };
        pages = group;
      }
    }
  }
  const handled = new Set();
  for (let page of pages) {
    // Notion can hand back a row (and a deal) a few seconds out of date right after someone edits them: DREAMINA 2
    // went out with the old link and the old contact because the link, the contact and the status were all changed
    // within a minute of the send. So wait until the row has been still for a minute, then read everything fresh.
    const age = Date.now() - Date.parse(page.last_edited_time);
    if (age < SETTLE_MS) await new Promise((r) => setTimeout(r, SETTLE_MS - age));
    page = await notion('GET', `/pages/${page.id}`).catch(() => page);
    if (plain(page.properties?.Status) !== SEND_STATUS) continue;
    const row = { ...readIntake(page), creator: plain(page.properties?.Creator) || '', caption: plain(page.properties?.['Post Caption']) || '', sentBefore: !!page.properties?.['Sent To Brand At']?.date?.start };
    let deal = pickDealForRow(row, deals);
    if (deal) deal = await freshDeal(deal);
    // Claim the row first: another run that sees "Sending..." from the last 3 minutes leaves it alone
    const note = String(plain(page.properties?.['Brand Send Note']) || '');
    if (/^Sending/.test(note) && Date.now() - Date.parse(page.last_edited_time) < 3 * 60e3) continue;
    // A personal (or trial, repost) video never goes to a brand, whoever switched it to Send to Brand
    if (notForBrand(page)) {
      await setRow(row.id, 'In Review', `Not sent: this is a ${(plain(page.properties?.TYPE) || 'personal').toLowerCase()} video, not a brand video.`).catch(() => {});
      out.blocked.push(`${row.title}: ${plain(page.properties?.TYPE) || 'personal'} video, not sent to any brand`);
      continue;
    }
    await notion('PATCH', `/pages/${row.id}`, { properties: { 'Brand Send Note': { rich_text: rt('Sending...') } } }).catch(() => {});
    try {
      // A deal run on WhatsApp (or no email deal at all, as with Brad's WhatsApp brands): the cut can't be emailed, so the
      // link goes to Harsh on WhatsApp to pass on, and the row counts as with the brand (Virash x Brad, Nov 18: "it was
      // shared on WhatsApp, so the link should also come to WhatsApp")
      if (row.frame && (!deal || deal.channel === 'WhatsApp')) {
        const who = deal ? `${deal.brand} × ${deal.creator}` : `${row.title}${row.creator ? ' × ' + row.creator : ''}`;
        // Each round is its own message, sent now: the 12-hour "same headline" filter swallowed the revised cut
        // (Virash x Brad, Nov 18: round 2 was done at 7:31 pm and Harsh never got the link)
        const rnd = (row.revisions || 0) + 1;
        await discord(`💬 **${who}: the ${rnd > 1 ? `revised cut (round ${rnd})` : 'cut'} is ready to send on WhatsApp**\n${row.frame}${row.caption ? `\nCaption: ${row.caption.slice(0, 300)}` : ''}\n${deal ? 'This brand is handled on WhatsApp' : 'No email deal for this video'}, so no email went out. Forward the link to the brand.`, 'pm', { now: true });
        await setRow(row.id, SENT_STATUS, `WhatsApp deal: the link went to Harsh on WhatsApp to pass on to the brand.`, new Date().toISOString());
        await moveCardToBrandApproval(row).catch(() => {});
        await tellThread(page, '📲 Handled on WhatsApp: the link went to Harsh to send to the brand.').catch(() => {});
        out.sent.push(`${row.title}: link sent to Harsh on WhatsApp`);
        continue;
      }
      // The editor's checklist for this round must be fully ticked first (Fotor x Chris, Dec 14: notes from Dec 9 were
      // only half done). The row waits on In Review; lib/editorloop.js sends it once every number is tapped.
      if (row.source === 'tracker' && row.revisions && EDITOR_LOOP_LIVE) {
        const open = await openChecklistFor(page);
        if (open.length) {
          await setRow(row.id, 'In Review', `${CHECKLIST_HOLD} items ${open.join(', ')} still open in the editor thread.`);
          await tellThread(page, `✋ Not sent to the brand yet: checklist ${open.length > 1 ? 'items' : 'item'} ${open.join(', ')} ${open.length > 1 ? 'aren\'t' : 'isn\'t'} ticked. Tap the number once that change is in, and the cut goes out on its own.`).catch(() => {});
          out.blocked.push(`${row.title}: checklist items ${open.join(', ')} open`);
          continue;
        }
      }
      const stop = sendBlocker(row, deal);
      if (stop) {
        await setRow(row.id, 'In Review', stop);
        await discord(`⚠️ **Couldn't send "${row.title}" to the brand**\n• ${stop}\n• The row is back on In Review.`, 'pm');
        out.blocked.push(`${row.title}: ${stop}`);
        continue;
      }
      let dup = await alreadySent(deal.id, row.frame, row.revisions ? latestChangeRound(row) : null);
      // Brand changes are never dropped (Harsh, Nov 16: "there can be multiple changes of brand, we can't ignore
      // those, it should be shared with the brand anyhow"). Frame.io keeps one link for every version, so a round is
      // only a repeat when the brand already got as many cut emails as there were rounds plus the first cut.
      if (dup && row.revisions && (await sentCutCount(deal.id, row.frame)) <= row.revisions) dup = null;
      if (dup) {
        await setRow(row.id, SENT_STATUS, `Already emailed to ${deal.brand} on ${String(dup.created_time).slice(0, 10)}, not sent again.`, dup.created_time);
        await moveCardToBrandApproval(row);
        out.sent.push(`${row.title}: already with ${deal.brand}`);
        continue;
      }
      if (handled.has(row.id)) continue;
      // Other rows of this deal waiting in this batch: one email with every link, each named by its video
      const mates = [];
      for (let q of pages) {
        if (q.id === page.id || handled.has(q.id)) continue;
        q = await notion('GET', `/pages/${q.id}`).catch(() => q);
        if (plain(q.properties?.Status) !== SEND_STATUS) continue;
        const r2 = { ...readIntake(q), creator: plain(q.properties?.Creator) || '', caption: plain(q.properties?.['Post Caption']) || '', sentBefore: !!q.properties?.['Sent To Brand At']?.date?.start, page: q };
        if (pickDealForRow(r2, deals)?.id !== deal.id || sendBlocker(r2, deal)) continue;
        if (await alreadySent(deal.id, r2.frame, r2.revisions ? latestChangeRound(r2) : null)) continue;
        mates.push(r2);
      }
      if (mates.length) {
        const all = [row, ...mates];
        for (const r of all) { handled.add(r.id); await notion('PATCH', `/pages/${r.id}`, { properties: { 'Brand Send Note': { rich_text: rt('Sending...') } } }).catch(() => {}); }
        const to = await sendCutGroup(all, deal);
        const now = new Date().toISOString();
        for (const r of all) {
          await setRow(r.id, SENT_STATUS, `Sent to ${to} in the ${deal.brand} thread, together with ${all.filter((x) => x !== r).map((x) => `"${x.title}"`).join(', ')}.`, now);
          await moveCardToBrandApproval(r).catch(() => {});
          await tellThread(r.page || page, `📤 **Sent to ${deal.brand}** for review. Waiting on their feedback.`).catch(() => {});
          out.sent.push(`${r.title} → ${to}`);
        }
        await discord(`📤 **${deal.brand} × ${deal.creator}: ${all.length} cuts sent to the brand in one email**\n${all.map((r) => `• Video ${videoNumber(r.title)}: ${r.frame}`).join('\n')}`, 'log');
        report.drafts?.push(`Cuts sent to ${deal.brand}: ${all.map((r) => r.title).join(', ')}`);
        continue;
      }
      handled.add(row.id);
      try { const H = await import('./heartbeat.js'); row.multi = (await H.dealCardsOf(deal, null)).length > 1; } catch { row.multi = false; }
      const to = await sendCut(row, deal);
      const now = new Date().toISOString();
      await setRow(row.id, SENT_STATUS, `Sent to ${to} in the ${deal.brand} thread.`, now);
      await moveCardToBrandApproval(row);
      await tellThread(page, `📤 **Sent to ${deal.brand}** for review. Waiting on their feedback.`);
      await discord(`📤 **${deal.brand} × ${deal.creator}: cut sent to the brand**\n• "${row.title}" went to ${to}\n• ${row.frame}`, 'log');
      out.sent.push(`${row.title} → ${to}`);
      report.drafts?.push(`Cut sent to ${deal.brand}: ${row.title}`);
    } catch (e) {
      const msg = String(e.message || e).slice(0, 300);
      await setRow(row.id, 'In Review', `Not sent: ${msg}`).catch(() => {});
      await discord(`⚠️ **Couldn't send "${row.title}" to ${deal?.brand || 'the brand'}**\n• ${msg}\n• The row is back on In Review.`, 'pm').catch(() => {});
      out.blocked.push(`${row.title}: ${msg}`);
      report.errors?.push(`Send to Brand ${row.title}: ${msg.slice(0, 120)}`);
    }
  }
  return out;
}
