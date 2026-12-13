// Gmail hides ("•••") any part of an email that is word for word the same as an earlier email in the thread. PromoCut
// x Brad, Dec 11-12 (Harsh: "the mail copy is not proper"): the Dec 11 11:17 PM email was the same "we've passed your
// notes to our editor" reply sent on Dec 10, so Nicole saw an empty email; the Dec 12 revised cut ended with the same
// link, closing line and sign-off as the Dec 11 cut, so everything after its first line was hidden. Pure.

// Our own emails in a deal transcript: "📨 2026-12-11 · us (NOOCAP) · Re: ...<br />Hi Nicole,..."
export function ourEmails(transcript) {
  return String(transcript || '').split(/\n(?=📨 )/).map((block) => {
    const m = block.match(/^📨\s*(\d{4}-\d{2}-\d{2})\s*·\s*us\b[^\n]*?·[^\n<]*?(?:<br\s*\/?>|\n)([\s\S]*)$/i);
    return m ? { date: m[1], body: m[2].replace(/<br\s*\/?>/gi, '\n').replace(/\\([[\]_*<>])/g, '$1') } : null;
  }).filter(Boolean);
}

const squash = (s) => String(s || '').toLowerCase().replace(/[‘’]/g, "'").replace(/\s+/g, ' ').trim();
const lines = (text) => String(text || '').replace(/<br\s*\/?>/gi, '\n').split(/\n/).map(squash).filter(Boolean);
const GREETING = /^(?:hi|hello|hey|dear)\b[^,]{0,40},?$/;
const SIGNOFF = /^(?:best|thanks|thank you|regards|best regards|kind regards|cheers|warmly|all the best)\b[,!.]?$/;

// The words that matter: the greeting line and everything from the sign-off on are left out
export function emailCore(text) {
  const l = lines(text);
  if (l.length && GREETING.test(l[0])) l.shift();
  const s = l.findIndex((x) => SIGNOFF.test(x));
  return (s >= 0 ? l.slice(0, s) : l).join(' ');
}

// The earlier email of ours this one repeats word for word (greeting and sign-off aside), or null
export function repeatsEarlier(body, transcript) {
  const core = emailCore(body);
  if (core.length < 20) return null;
  return ourEmails(transcript).reverse().find((e) => emailCore(e.body) === core) || null;
}

// The body lines (between greeting and sign-off) that an earlier email of ours already had, word for word
export function repeatedLines(body, transcript) {
  const seen = new Set(ourEmails(transcript).flatMap((e) => lines(e.body)));
  const l = lines(body);
  if (l.length && GREETING.test(l[0])) l.shift();
  const s = l.findIndex((x) => SIGNOFF.test(x));
  return (s >= 0 ? l.slice(0, s) : l).filter((x) => seen.has(x));
}

// A revised cut email that says something new: when the review link went out before, it says the same link now opens
// the updated cut, and any closing line already used in the thread is swapped for one about this round
export function freshCutBody(body, transcript, frame, round) {
  const earlier = ourEmails(transcript);
  if (!earlier.length) return body;
  const sent = new Set(earlier.flatMap((e) => lines(e.body)));
  const r = round > 1 ? ` (round ${round})` : '';
  let out = String(body || '').split('\n').map((line) => {
    const t = squash(line);
    if (!t || !sent.has(t) || (frame && t.includes(squash(frame))) || GREETING.test(t) || SIGNOFF.test(t)) return line;
    if (/\bapprove\b|\bfeedback\b|let us know/.test(t)) return `Please let us know if this version${r} is good to go, or what else you'd like changed.`;
    return line;
  }).join('\n');
  if (frame && earlier.some((e) => e.body.includes(frame)) && !/same (?:review )?link/i.test(out)) {
    const note = `It's the same review link as before, and it now opens the updated cut${r}.`;
    const lines2 = out.split('\n');
    const i = lines2.findIndex((x) => x.includes(frame));
    if (i >= 0) { lines2.splice(i + 1, 0, '', note); out = lines2.join('\n').replace(/\n{3,}/g, '\n\n'); }
  }
  return out;
}
