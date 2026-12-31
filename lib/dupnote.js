// One reading of the "DUPLICATE of BD-x" note, shared by the duplicate sweep (dupedeals.js), Agency HQ's money
// (revenue.js) and the thread match (inbox.js). Luma AI x Lindsay BD-106 (Dec 29-31): its note said "Never a duplicate of
// BD-92", each of the three read that as "duplicate of BD-92", so the December deal ($1,200, INV-013) was paused again
// after every unpause, left out of the money, and would never have been chased. Pure.
const DENIED = /\b(?:never|not|isn't|wasn't|no longer|nor)\s+(?:been\s+)?(?:really\s+|actually\s+|treated\s+as\s+|marked\s+(?:as\s+)?)?(?:a\s+|an\s+|the\s+|any\s+)?(?:real\s+|true\s+)?(?:duplicate|copy)\s+(?:of|deal)\b(?:\s+BD-?\d+)?/gi;
export const withoutDenials = (text) => String(text || '').replace(/[\u2018\u2019]/g, "'").replace(DENIED, ' ');
// The BD number a note says this deal is a copy of, or null
export function duplicateOf(text) {
  const m = withoutDenials(text).match(/\bDUPLICATE\s+of\s+BD-?(\d+)/i);
  return m ? Number(m[1]) : null;
}
// Agency HQ also takes "DUPLICATE of ..." and "DUPLICATE deal" with no number
export const saysDuplicate = (text) => /\bDUPLICATE\s+(?:of|deal)\b/i.test(withoutDenials(text));
