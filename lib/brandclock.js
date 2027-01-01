// Rule 87 (system check, Nov 30): a follow-up waits for the time the brand itself named. "Feedback early next week
// after Thanksgiving" (HubSpot x Duncan), "we'll send you the final brief well before production" (Renoise x Chris) and
// "please wait for our confirmation" (AI Inspo x Duncan) each set the brand's own clock, and all three were chased
// inside it on Nov 30 and rejected by the afternoon check. The PM LESSONS row had no code guard, so the heartbeat could
// draft the same chase again. Pure functions: the heartbeat reads the deal's conversation and skips the Follow-up
// while brandClock says the brand's time has not run out. Payment chases are never held by this (rule 80).

const DAY = 864e5;
const WEEKDAYS = ['sunday', 'monday', 'tuesday', 'wednesday', 'thursday', 'friday', 'saturday'];
const MONTHS = ['jan', 'feb', 'mar', 'apr', 'may', 'jun', 'jul', 'aug', 'sep', 'oct', 'nov', 'dec'];
// A go-ahead with no date ("wait for our confirmation") holds the chase, but never for good: after this many days the
// usual follow-up can go again, so a brand that forgot never stalls the deal (Harsh, Nov 17: keep following up)
export const OPEN_HOLD_DAYS = 14;

// The sentence has to be about the brand coming back to us, so "we'd like it live next week" is not a clock
const COMES_BACK = /\b(feedback|get(?:ting)? back|back to you|update|let you know|confirm|confirmation|review|respond|reply|answer|brief|go-?ahead|green light|approv\w*|hear from|follow up|circle back|reach out|send|share|revert|come back|notes?|comments?)\b/i;

const iso = (t) => new Date(t).toISOString().slice(0, 10);
const utcDay = (s) => { const t = Date.parse(`${String(s).slice(0, 10)}T00:00:00Z`); return Number.isFinite(t) ? t : NaN; };

// The newest brand email in a deal's conversation (the transcript lib/memory.js keeps on the deal page):
// "📨 2026-11-26 · brand (Joe <joe@hubspot.com>) · subject\nbody". Returns { date, text } or null.
export function latestBrandMessage(transcript) {
  const parts = String(transcript || '').split(/(?=^📨 )/m);
  let last = null;
  for (const p of parts) {
    const m = p.match(/^📨 (\d{4}-\d{2}-\d{2}) · brand\b[^\n]*\n([\s\S]*)$/);
    if (m) last = { date: m[1], text: m[2].trim() };
  }
  return last;
}

// The quoted older emails under a reply ("On Mon, Nov 23 ... wrote:") are not what the brand just said
function ownWords(text) {
  return String(text || '').split(/\n\s*(?:On .{5,120}wrote:|-{2,} ?Original Message|From: .+\n(?:Sent|Date): )/i)[0];
}

function sentences(text) {
  return ownWords(text).replace(/\s+/g, ' ').split(/(?<=[.!?])\s+|\s+-\s+/).map((s) => s.trim()).filter(Boolean);
}

// Monday of the week after the one `t` falls in (weeks run Monday to Sunday)
function nextMonday(t) {
  const d = new Date(t).getUTCDay();
  return t + ((8 - d) % 7 || 7) * DAY;
}

function explicitDate(s, sent) {
  const y = new Date(sent).getUTCFullYear();
  const mk = (mon, dd) => {
    const mi = MONTHS.indexOf(String(mon).slice(0, 3).toLowerCase());
    const n = Number(dd);
    if (mi < 0 || !(n >= 1 && n <= 31)) return NaN;
    let t = Date.UTC(y, mi, n);
    if (t < sent - 60 * DAY) t = Date.UTC(y + 1, mi, n); // "January 5" written in December
    return t;
  };
  const M = '(jan(?:uary)?|feb(?:ruary)?|mar(?:ch)?|apr(?:il)?|may|june?|july?|aug(?:ust)?|sep(?:t(?:ember)?)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)';
  const a = s.match(new RegExp(`\\b(?:by|on|after|until|before|around)\\s+(?:the\\s+)?${M}\\.?\\s+(\\d{1,2})(?:st|nd|rd|th)?\\b`, 'i'));
  if (a) return mk(a[1], a[2]);
  const b = s.match(new RegExp(`\\b(?:by|on|after|until|before|around)\\s+(?:the\\s+)?(\\d{1,2})(?:st|nd|rd|th)?\\s+(?:of\\s+)?${M}\\b`, 'i'));
  if (b) return mk(b[2], b[1]);
  return NaN;
}

// When the brand's own clock runs out, or null when the message names none.
// text: the brand's newest email; sentDay: its date (YYYY-MM-DD). Returns { until: 'YYYY-MM-DD', why }.
// The follow-up may go from `until` on.
export function brandClock(text, sentDay) {
  const sent = utcDay(sentDay);
  if (!Number.isFinite(sent)) return null;
  let best = null;
  const take = (t, why) => { if (Number.isFinite(t) && t > sent && (!best || t > best.t)) best = { t, why }; };
  for (const s of sentences(text)) {
    // System check Dec 26 (morning): "the client has asked for everything to go live in January" (HubSpot x Duncan,
    // Joe Dec 21) names no "feedback"/"update" word, so it never reached the clock and the heartbeat drafted "any update
    // on the January go-live?" on Dec 25; the second reader held it. A go-live or campaign moved to a named month holds
    // the chase until that month starts (lesson "When the brand says when it will come back...", seen 4 times).
    const moved = s.toLowerCase().match(/\b(?:go(?:es|ing)?[- ]live|launch(?:es|ing)?|(?:pushed|moved|postponed|delayed|shifted)(?: back)?(?: to| until| into)?|resum(?:e|es|ing))\b[^.?!]{0,60}?\b(?:in|to|until|into)\s+(jan(?:uary)?|feb(?:ruary)?|march|april|may|june|july|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/);
    if (moved && !/\?\s*$/.test(s)) {
      const mi = MONTHS.indexOf(moved[1].slice(0, 3));
      const d = new Date(sent);
      let y = d.getUTCFullYear();
      if (Date.UTC(y, mi, 1) <= sent) y += 1;
      // ...and through that month's first working week: "go live in January" is the go-live window, not a promise to write
      // on the 1st, and a check-in on New Year's Day chased before the brand's clock had run (HubSpot x Duncan, Jan 1 00:15
      // UTC; second reader held it, morning check Jan 1 rejected it; lesson seen 5 times). Same as "early January" (the 11th).
      take(Date.UTC(y, mi, 8), `the brand moved it to ${moved[1]}`);
    }
    if (!COMES_BACK.test(s)) continue;
    // A question to us ("could you share it next week?") is our deadline, not their clock
    if (/\?\s*$/.test(s) && /\b(could|can|would|will) you\b/i.test(s)) continue;
    const q = s.toLowerCase();
    if (/\b(?:early|later|mid|end of|by|sometime|over|during)?\s*next week\b|\bafter (?:the )?(?:thanksgiving|holidays?)\b/.test(q)) take(nextMonday(nextMonday(sent)), 'the brand said it comes back next week');
    else if (/\b(?:this|end of (?:the|this)) week\b|\bby (?:the )?end of (?:the )?week\b|\bbefore the weekend\b/.test(q)) take(nextMonday(sent), 'the brand said it comes back this week');
    if (/\b(?:early|later|mid|end of|by|sometime|in)?\s*next month\b/.test(q)) {
      const d = new Date(sent);
      take(Date.UTC(d.getUTCFullYear(), d.getUTCMonth() + 2, 1), 'the brand said it comes back next month');
    }
    if (/\btomorrow\b/.test(q)) take(sent + 2 * DAY, 'the brand said it comes back tomorrow');
    const n = q.match(/\b(?:in|within|over)\s+(?:the\s+)?(?:next\s+)?(\d{1,2}|a few|a couple(?: of)?|two|three|four|five)\s+(business |working )?days\b/);
    if (n) {
      const w = { 'a few': 3, 'a couple': 2, 'a couple of': 2, two: 2, three: 3, four: 4, five: 5 }[n[1]] ?? Number(n[1]);
      take(sent + (Math.ceil(n[2] ? (w * 7) / 5 : w) + 1) * DAY, `the brand said it comes back in ${n[1]} ${n[2] || ''}days`.replace(/\s+/g, ' '));
    }
    const wd = q.match(/\b(?:by|on|until|before)\s+(monday|tuesday|wednesday|thursday|friday)\b/);
    if (wd) {
      const target = WEEKDAYS.indexOf(wd[1]);
      const ahead = ((target - new Date(sent).getUTCDay() + 7) % 7) || 7;
      take(sent + (ahead + 1) * DAY, `the brand said it comes back by ${wd[1][0].toUpperCase()}${wd[1].slice(1)}`);
    }
    // "in late December", "early January", "mid-January", "by the end of January": the brand's own window, chased only
    // once it has passed (Vmake AI x Lindsay, Dec 21: Bruce said the brand plans a new brief "in late December" and the
    // heartbeat drafted a follow-up 3 days later; the second reader held it, night system check)
    const part = q.match(/\b(early|mid|middle of|late|end of|the end of)[- ]+(jan(?:uary)?|feb(?:ruary)?|march|april|may|june|july|aug(?:ust)?|sep(?:tember)?|oct(?:ober)?|nov(?:ember)?|dec(?:ember)?)\b/);
    if (part) {
      const mi = MONTHS.indexOf(part[2].slice(0, 3));
      const d = new Date(sent);
      let y = d.getUTCFullYear();
      if (Date.UTC(y, mi + 1, 1) <= sent) y += 1; // "early January" written in December
      const day = /early/.test(part[1]) ? 11 : /mid|middle/.test(part[1]) ? 21 : 0;
      take(day ? Date.UTC(y, mi, day) : Date.UTC(y, mi + 1, 1), `the brand said ${part[1]} ${part[2]}`.replace(/\s+/g, ' '));
    }
    // A new or final brief the brand plans to send, with no date: hold like a go-ahead (capped below)
    if (/\b(?:will|plans? to|planning to|going to|intends? to)\s+(?:provide|send|share|give)\s+(?:you\s+|us\s+)?(?:a|the|an)\s+(?:new|updated|revised|fresh|final)\s+brief\b/.test(q)) {
      take(sent + OPEN_HOLD_DAYS * DAY, 'the brand said a new brief is coming');
    }
    const ex = explicitDate(s, sent);
    if (Number.isFinite(ex)) take(ex + DAY, `the brand named ${iso(ex)}`);
    // A go-ahead or a later brief with no date: hold, capped at OPEN_HOLD_DAYS
    if (/\bwell before (?:production|filming|the shoot)\b|\b(?:wait|hold off|hold on)\b[^.]{0,40}\b(?:our|my|the client'?s?|their)\s+(?:[\w-]+\s+)?(?:confirmation|go-?ahead|approval|green light|update|brief)\b|\buntil we (?:confirm|get back|come back|share|send)\b|\bfinal brief\b[^.]{0,60}\b(?:will|to)\s+(?:be\s+)?(?:come|follow|shared|sent|share|send)\b|\bwe(?:'ll| will) (?:let you know|confirm|get back to you|reach out)\s+(?:once|when|as soon as)\b/.test(q)
      // System check Dec 3 (Valchy AI x Valeri): Kico wrote "the project is paused for now ... I'll reach out as soon as
      // I have an update" and the heartbeat drafted a chase 3 days later. "I'll" counts like "we'll", and a paused
      // project is the brand's own clock too.
      || /\b(?:i|we)(?:'ll| will) (?:let you know|confirm|get back to you|reach out|be in touch|update you)\b[^.]{0,30}\b(?:once|when|as soon as)\b/.test(q)
      || /\b(?:project|campaign|collab\w*|partnership|it)\s+(?:is|has been|was)\s+(?:currently\s+)?(?:paused|on hold)\b|\bnot going to send\b[^.]{0,80}\buntil\b/.test(q)
      // System check Dec 11 (Renoise x Chris): Helen wrote "We'll send you the final version as soon as it's ready, and
      // we can then agree on the content direction together before you start working on the script"; the words were
      // "final version", not "final brief", so the heartbeat chased the Dec 8 script draft 3 days later.
      || /\b(?:i|we)(?:'ll| will) (?:send|share)(?: you| over| it)? (?:the |our |an? )?(?:final|updated|new|revised|latest)\s+(?:version|brief|direction)\b[^.]{0,40}\b(?:once|when|as soon as)\b/.test(q)
      || /\bagree on the (?:content |creative )?direction\b[^.]{0,40}\bbefore you (?:start|begin)\b/.test(q)) {
      take(sent + OPEN_HOLD_DAYS * DAY, 'the brand asked us to wait for its own go-ahead or brief');
    }
  }
  return best ? { until: iso(best.t), why: best.why } : null;
}

// Should the follow-up wait? transcript: the deal's conversation; today: 'YYYY-MM-DD' (defaults to now).
// Returns the reason to skip, or null.
// Work we sent after the brand's newest email (a script, a cut or a review link): their "we'll come back to you" is
// overtaken, they now owe us an answer on that. Renoise x Chris (Harsh, Dec 14): Helen said the final brief may still
// change, we sent the script on Dec 8 anyway, and the hold kept the script from being chased for 6 days. Pure.
const DELIVERY = /\[attached:[^\]]*\b(?:script|cut|draft|video)\b|\bf\.io\/|\bframe\.io\/|\b(?:attached|here) is the (?:revised )?(?:script|cut|video)\b|\bscript (?:draft )?(?:is )?attached\b|\bthe (?:revised )?cut of\b/i;
export function deliveredSinceBrand(transcript) {
  const parts = String(transcript || '').split(/(?=^📨 )/m);
  let delivered = null;
  for (const p of parts) {
    const head = p.match(/^📨 (\d{4}-\d{2}-\d{2}) · ([^·\n]+)·/);
    if (!head) continue;
    if (/^brand\b/.test(head[2].trim())) delivered = null;
    else if (DELIVERY.test(p)) delivered = head[1];
  }
  return delivered;
}

export function followupWaitsForBrand(transcript, today = iso(Date.now())) {
  const m = latestBrandMessage(transcript);
  if (!m) return null;
  if (deliveredSinceBrand(transcript)) return null;
  const c = brandClock(m.text, m.date);
  if (!c || String(today) >= c.until) return null;
  return `${c.why} (their email of ${m.date}), so no chase before ${c.until}`;
}
