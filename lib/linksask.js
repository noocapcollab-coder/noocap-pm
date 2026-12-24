// Rule 121 (KooKo AI x Valeri, Dec 23 night check): the brand asked for "all the post links (IG & TT & YT & FB) and the
// ad codes for Instagram, TikTok", and a Posted links draft went to Approvals with only TikTok and YouTube, beside a
// separate billing draft. The lesson had no code guard (bug hunter Dec 23 night). Before a Posted links email is drafted,
// what the deal says we still owe (Deal Memory's OPEN NOW, the Next Action) is read for the platforms and ad codes the
// brand asked for; anything the links we hold do not cover goes to Harsh as one ask instead of a half email. Pure.

const PLATFORMS = [
  { name: 'Instagram', ask: /\b(?:instagram|insta|ig)\b/i, url: /instagram\.com\//i },
  { name: 'TikTok', ask: /\b(?:tik ?tok|tt)\b/i, url: /tiktok\.com\//i },
  { name: 'YouTube', ask: /\b(?:youtube|yt)\b/i, url: /youtube\.com\/|youtu\.be\//i },
  { name: 'Facebook', ask: /\b(?:facebook|fb)\b/i, url: /facebook\.com\/|fb\.watch\//i },
];
// Links to the posts themselves; a bio, tracking or UTM link the brand wants us to place is not a post link
const LINKS_WORD = /\b(?:post(?:ed)?|live|video|published)\s+(?:post\s+)?(?:links?|URLs?)\b|\ball\s+(?:the\s+)?(?:post\s+)?links\b|\blinks?\s+(?:to|for|of)\s+(?:the\s+|each\s+|every\s+|all\s+)?(?:posts?|videos?|reels?)\b/i;
const NOT_POST_LINK = /\b(?:bio|tracking|utm|referral|affiliate|landing|signup|sign-up|download|app)\s+links?\b|\blink\s+in\s+bio\b/i;
const CODE_WORD = /\b(?:ads?|spark|partnership|boost(?:ing)?)\s*codes?\b/i;

// The part of the deal record that says what is still owed: Deal Memory's OPEN NOW section and the Next Action
export function owedText(memory = '', nextAction = '') {
  const m = String(memory || '').match(/OPEN NOW:([\s\S]*?)(?=\n\s*(?:AGREED|HISTORY|BILLING)\s*:|$)/i);
  return [m ? m[1] : '', String(nextAction || '')].join('\n');
}

// Sentences of the owed text that ask for links or ad codes, with what each asks for
// ("Waiting on brand: confirm the ad code worked" is theirs to do, not an ask of ours)
function askLines(text) {
  return String(text || '').split(/(?<=[.!?;])\s+|\n+/).filter((s) => !/waiting on (?:the )?brand/i.test(s)).filter((s) => (LINKS_WORD.test(s) && !NOT_POST_LINK.test(s) && PLATFORMS.some((p) => p.ask.test(s))) || CODE_WORD.test(s));
}

// Ad codes are there when the text names a code with a value, or carries a long code token (#AbC...= spark codes)
export function hasAdCodes(text = '') {
  const t = String(text || '');
  return /\b(?:ad|spark|partnership|boost(?:ing)?)\s*codes?\b[^\n]{0,40}?[:=\-–]\s*\S{8,}/i.test(t) || /#[A-Za-z0-9+/=]{20,}/.test(t);
}

// What the brand asked for that `have` (the links we hold, any Send With Invoice text) does not cover: a list of plain
// names such as ['Instagram link', 'Facebook link', 'ad codes']. Empty when nothing is missing or nothing was asked.
export function missingAskedLinks(owed = '', have = '') {
  const lines = askLines(owed);
  if (!lines.length) return [];
  const got = String(have || '');
  const missing = [];
  const linkLines = lines.filter((s) => LINKS_WORD.test(s) && !NOT_POST_LINK.test(s));
  for (const p of PLATFORMS) if (linkLines.some((s) => p.ask.test(s)) && !p.url.test(got)) missing.push(`${p.name} link`);
  if (lines.some((s) => CODE_WORD.test(s)) && !hasAdCodes(got)) missing.push('ad codes');
  return missing;
}
