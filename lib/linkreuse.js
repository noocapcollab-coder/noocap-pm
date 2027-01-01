// Upfluence x Duncan, Jan 1 (night check): Upfluence asked for the live links of video 2 and proof of the two Stories.
// The WhatsApp-answer reply first held links nobody gave, then, told to "get them from the thread", it took the links
// our Nov 16 email had sent for the FIRST video and handed them over as video 2's, adding that Duncan "posted" the
// Stories and "connected his Instagram", which nobody on our side said. Video 2's card was still at 10- To Post.
//
// A draft that gives a later video's links (video 2, the second video...) using post links our side already sent earlier
// in the same conversation is giving an earlier video's links, so it waits for Harsh with the real links asked for.
// Resending links the brand asked to see again is left alone: only drafts that label them as another video count. Pure.

const POST_URL = /https?:\/\/(?:www\.|m\.|vm\.)?(?:instagram\.com|tiktok\.com|youtube\.com|youtu\.be|facebook\.com|fb\.watch|linkedin\.com|x\.com|twitter\.com)\/[^\s<>)\]"']+/gi;
// "video 2", "second video", "2nd reel", "reel #3"
const LATER_VIDEO = /\b(?:(?:video|reel|short|post)s?\s*#?\s*(?:[2-9]|two|three|four|five)\b|(?:second|third|fourth|fifth|2nd|3rd|4th|5th|next|other)\s+(?:video|reel|short|post)s?\b)/i;

// The post itself: host + path, no query string, no trailing slash, lower case
export function normPostUrl(u) {
  try {
    const x = new URL(String(u).replace(/[.,;:!?]+$/, '').replace(/\\_/g, '_'));
    return (x.hostname.replace(/^(?:www|m|vm)\./, '') + x.pathname.replace(/\/+$/, '')).toLowerCase();
  }
  catch { return ''; }
}

export function postUrls(text) {
  return [...new Set((String(text || '').replace(/\\_/g, '_').match(POST_URL) || []).map(normPostUrl).filter(Boolean))];
}

// The post links our side already sent, read from the deal's 📨 history ("📨 <date> · us (NOOCAP) ·" or "X's team").
export function ourSentLinks(transcript) {
  const out = new Map();
  for (const block of String(transcript || '').split(/(?=📨\s)/)) {
    const head = block.match(/^📨\s*(\d{4}-\d{2}-\d{2})\s*·\s*([^·\n]+)·/);
    if (!head) continue;
    if (!/^\s*(?:us\b|.+?'s team\b)/i.test(head[2])) continue;
    for (const u of postUrls(block)) if (!out.has(u)) out.set(u, head[1]);
  }
  return out;
}

// Returns the earlier date the links were sent on, or '' when the draft is fine
export function relabelsEarlierLinks(body, transcript) {
  const b = String(body || '');
  if (!LATER_VIDEO.test(b)) return '';
  const mine = postUrls(b);
  if (!mine.length) return '';
  const sent = ourSentLinks(transcript);
  const old = mine.filter((u) => sent.has(u));
  // Every link in the draft was already sent before: nothing in it is the later video's own post
  if (old.length && old.length === mine.length) return sent.get(old[0]);
  return '';
}
