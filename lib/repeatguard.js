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
  // An email that already says the link now opens the updated cut gets no second note: CapCut x Brad round 3 (Dec 18,
  // system check night) read "It's the same review link as before..." then "This review link now opens the updated cut"
  if (frame && earlier.some((e) => e.body.includes(frame)) && !/same (?:review )?link|now opens the (?:updated|revised|new) cut/i.test(out)) {
    const note = `It's the same review link as before, and it now opens the updated cut${r}.`;
    const lines2 = out.split('\n');
    const i = lines2.findIndex((x) => x.includes(frame));
    if (i >= 0) { lines2.splice(i + 1, 0, '', note); out = lines2.join('\n').replace(/\n{3,}/g, '\n\n'); }
  }
  return out;
}

// The day the brand sent its notes, as the brand would write it. The deal history stamps emails with the IST date, so
// a US brand's evening email showed up as "the notes you sent on December 17" when it was still December 16 for them
// (Squarespace x Duncan, Dec 16 20:00 UTC; system check Dec 17 morning). With the email's own time (the "[from:...]"
// tag on the draft's Why) the date is written in New York time, the brand-side clock the PM already uses for sending
// days; without it the history date stays. Pure.
export function brandNotesDay(transcript, sentAt) {
  const t = Date.parse(sentAt || '');
  if (Number.isFinite(t)) return new Date(t).toLocaleDateString('en-US', { timeZone: 'America/New_York', month: 'long', day: 'numeric' });
  const notes = String(transcript || '').split(/\n(?=📨 )/).map((b) => (b.match(/^📨\s*(\d{4}-\d{2}-\d{2})\s*·\s*brand\b/i) || [])[1]).filter(Boolean).pop();
  const months = ['January', 'February', 'March', 'April', 'May', 'June', 'July', 'August', 'September', 'October', 'November', 'December'];
  return notes ? `${months[Number(notes.slice(5, 7)) - 1]} ${Number(notes.slice(8, 10))}` : '';
}

// A revised script email that says something new. CapCut x Chris (3), Dec 13 22:26 UTC (system check Dec 14 morning):
// the writer wrote the revised third script email word for word like our Dec 7 and Dec 8 ones, so sendGuard held it as a
// repeat and the script Mia was promised "within 2 to 3 working days" waited for Harsh. When the body repeats an earlier
// email of ours, its core becomes a line naming the date of the brand's latest notes; greeting and sign-off stay. Pure.
export function freshScriptBody(body, transcript, sentAt) {
  const text = String(body || '');
  if (!repeatsEarlier(text, transcript)) return text;
  const day = brandNotesDay(transcript, sentAt);
  const when = day ? ` on ${day}` : '';
  const all = text.split('\n');
  const greet = all.findIndex((l) => l.trim());
  const sign = all.findIndex((l, i) => i > greet && SIGNOFF.test(squash(l)));
  const head = greet >= 0 && GREETING.test(squash(all[greet])) ? all[greet] : '';
  const tail = sign >= 0 ? all.slice(sign).join('\n') : '';
  const core = `Attached is the updated script, reworked around the notes you sent${when}. Could you take a look and tell us if it's approved, or what else you'd like changed?`;
  return [head, core, tail].filter(Boolean).join('\n\n');
}

// A fixed acknowledgement (script_changes_ack, video_changes_ack and the like) that would repeat an earlier email of ours
// word for word. Renoise x Chris (Dec 15 and again Dec 16 05:45 UTC), CapCut x Chris (Dec 15 night) and Fotor x Chris
// (Dec 16 06:37 UTC): the brand sent a new round of notes, the template matched our earlier ack, and sendGuard held it as
// "Needs you", so the brand's notes waited for Harsh (PM LESSONS: "A fixed acknowledgement that would repeat our earlier
// email word for word is reworded around what the brand just sent"). The template's promise and timing stay; its
// opening thanks becomes one naming the date of the brand's newest notes, so the email is new. Pure.
export function freshAckBody(body, transcript, sentAt) {
  const text = String(body || '');
  if (!repeatsEarlier(text, transcript)) return text;
  const day = brandNotesDay(transcript, sentAt);
  const when = day ? ` on ${day}` : '';
  const open = `Thanks for the new round of notes you sent${when}.`;
  const thanks = /\bThanks for (?:the|your)(?: new)? (?:notes|feedback|comments|changes)[^.!]*[.!]/i;
  if (thanks.test(text)) return text.replace(thanks, open);
  const all = text.split('\n');
  const greet = all.findIndex((l) => l.trim());
  if (greet >= 0 && GREETING.test(squash(all[greet]))) { all.splice(greet + 1, 0, '', open); return all.join('\n').replace(/\n{3,}/g, '\n\n'); }
  return `${open}\n\n${text}`;
}

// Rule 76, near-copy half (Joylo x Chris and SpeakOn x Chris, Nov 23; Dec 31 afternoon check). A follow-up that is not
// word for word our earlier email but copies whole sentences of it reads as the same email again, and Gmail folds the
// copied part away. A sentence of 6+ words that an earlier email of ours already had is dropped, unless it carries a link
// or is the follow-up's only question, and an email that would be left with nothing between greeting and sign-off is
// kept as written (rule 77; sendGuard still holds an exact repeat). The afternoon check's fix (1b36c9f1) was committed
// but never pushed; bug hunter Dec 31 night rebuilt it. Pure.
export function freshFollowupBody(body, transcript) {
  const text = String(body || '');
  const earlier = ourEmails(transcript).map((e) => squash(e.body.replace(/\n+/g, ' ')));
  if (!earlier.length) return text;
  const all = text.split('\n');
  const greet = all.findIndex((l) => l.trim());
  const g = greet >= 0 && GREETING.test(squash(all[greet])) ? greet : -1;
  const sign = all.findIndex((l, i) => i > g && SIGNOFF.test(squash(l)));
  const end = sign >= 0 ? sign : all.length;
  const sentencesOf = (l) => l.split(/(?<=[.!?])\s+/);
  const questions = all.slice(g + 1, end).flatMap(sentencesOf).filter((x) => /\?\s*$/.test(x.trim()));
  const copied = (x) => {
    const t = squash(x);
    return t.split(' ').length >= 6 && !/https?:\/\//.test(x) && earlier.some((e) => e.includes(t));
  };
  let dropped = 0;
  const core = all.slice(g + 1, end).map((l) => {
    if (!l.trim()) return l;
    const kept = sentencesOf(l).filter((x) => {
      if (!copied(x)) return true;
      if (/\?\s*$/.test(x.trim()) && questions.length === 1) return true;
      dropped += 1;
      return false;
    });
    return kept.join(' ');
  });
  if (!dropped) return text;
  const left = core.join(' ').trim();
  if (left.split(/\s+/).filter(Boolean).length < 4) return text;
  return [...all.slice(0, g + 1), ...core, ...all.slice(end)].join('\n').replace(/\n{3,}/g, '\n\n');
}
