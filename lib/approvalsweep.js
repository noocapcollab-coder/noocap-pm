// Safety net for brand approvals (Harsh, Dec 17). "A brand approving the cut moves the tracker row to To Post" came
// back 5 times (Upfluence x Duncan Nov 12, Manyfast x Chris Nov 26, HoneyBook x Chris Dec 6, Riverside x Duncan Dec 7,
// PromoCut x Brad Dec 14): each time the email reader labelled the approval differently and one more phrase was added
// to the inbox path. This doesn't depend on the label: once an hour it reads each deal's thread, and when the brand's
// newest email after our latest cut is a go-ahead and the EDIT TRACKER row still says With Brand, the row moves to To
// Post (stamping Approved At, which sends the editor's APPROVED alert) with the brand's words as the note.

// The go-ahead to post, in the words brands use. Pure.
const GO = /\b(?:(?:it'?s|is|are|all|fully|video|cut|draft|edit|everything)\s+)?approved\b|\bapprove (?:it|this|the (?:video|cut|draft))\b|\b(?:looks?|looking) (?:great|good|perfect|amazing|awesome|fantastic|excellent)\b|\bgood to go\b|\b(?:clear(?:ed)?|good|ready|free|ok(?:ay)?) to (?:go live|post|publish)\b|\bgo ahead (?:and |with )?(?:post|publish|go live|posting|publishing)\b|\b(?:you )?can (?:now )?(?:post|publish|go live)\b|\bwhen can (?:we|you|it) go live\b|\bfeel free to (?:post|publish|go live)\b|\bplease (?:post|publish|go live)\b|\bgreen light\b|\bsend (?:us|me) the (?:live )?link once (?:it'?s|you'?re) (?:live|posted|up)\b/i;
// Anything that asks for a change, a question about the cut itself, or a script: not a clean go-ahead. Pure.
const HOLD = /\b(?:but|however|except|change|changes|tweak|tweaks|edit|edits|adjust|fix|swap|remove|replace|re-?record|reshoot|shorten|trim|add(?:ing)? (?:a|the|our)|one (?:small |more |last )?(?:note|thing|comment|request)|small (?:note|thing|request)|feedback (?:below|attached|in the doc)|scripts?|before (?:posting|publishing|going live)|hold off|don'?t (?:post|publish)|not yet|wait)\b|\d{1,2}:\d{2}/i;

export function goAhead(text) {
  const t = String(text || '').replace(/\s+/g, ' ').trim();
  return !!t && GO.test(t) && !HOLD.test(t);
}

// The brand's newest email after our latest cut, if it is a go-ahead (under 5 days old). Pure check on the transcript
// lines lib/memory.js writes ("📨 2026-12-14 · us (NOOCAP) · subject<br />body" / "📨 … · brand (Name <a@b>) · …").
export function missedApproval(transcript, now = Date.now()) {
  const blocks = String(transcript || '').split(/\n(?=📨 )/);
  let cutAt = -1;
  const parsed = blocks.map((b) => {
    const m = b.match(/^📨\s*(\d{4}-\d{2}-\d{2})\s*·\s*(us|brand)\b[^\n]*?(?:<br\s*\/?>|\n)([\s\S]*)$/i);
    if (!m) return null;
    const body = m[3].replace(/<br\s*\/?>/gi, '\n').replace(/\\([[\]_*<>])/g, '$1');
    return { date: m[1], who: m[2].toLowerCase(), own: body.split(/\n(?:On .{5,120}wrote:|发件人|From: |-----Original)/)[0].trim() };
  });
  parsed.forEach((p, i) => {
    if (p && p.who === 'us' && /https?:\/\/\S+/.test(p.own) && /\b(?:cut|video|draft|edit|version|v\d)\b/i.test(p.own) && !/\bscript\b/i.test(p.own)) cutAt = i;
  });
  if (cutAt < 0) return null;
  const after = parsed.slice(cutAt + 1).filter((p) => p && p.who === 'brand');
  const last = after[after.length - 1];
  if (!last || !goAhead(last.own) || now - Date.parse(last.date) > 5 * 864e5) return null;
  // We already answered the approval (an "approved" acknowledgement after it): the inbox path handled it
  return { date: last.date, text: last.own.slice(0, 600) };
}

// Once an hour (heartbeat): deals whose cut is out, with a row still With Brand after a go-ahead
export async function catchUpApprovals() {
  const { openDeals, claimOnce } = await import('./briefs.js');
  const { readTranscript } = await import('./memory.js');
  const { findIntakeRow, setIntake } = await import('./intake.js');
  const deals = (await openDeals()).filter((d) => d.channel !== 'WhatsApp' && d.threadId && ['Submitted', 'Approved'].includes(d.stage));
  const out = [];
  for (const deal of deals) {
    const hit = missedApproval(await readTranscript(deal.id, 60000).catch(() => ''));
    if (!hit) continue;
    const row = await findIntakeRow(deal).catch(() => null);
    if (!row || row.status !== 'With Brand') continue;
    if (!(await claimOnce(`Approval sweep · ${row.id} · ${hit.date}`, 24 * 14).catch(() => false))) continue;
    await setIntake(row, 'To Post', { note: hit.text });
    out.push(`${deal.brand} × ${deal.creator}: "${row.title}" moved to To Post after the brand's go-ahead on ${hit.date} ("${hit.text.split('\n')[0].slice(0, 80)}")`);
  }
  return out;
}
