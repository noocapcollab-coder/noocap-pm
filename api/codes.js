// The creator's private page for ad codes and post links (codes.html). The signed link opens one deal only, and shows
// the brand name and what is missing, never money or emails. See lib/adcodes.js.
import { linkValid, stateOf, received, PLATFORMS, postLinks, repostPending } from '../lib/adcodes.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  const src = req.method === 'POST' ? (req.body || {}) : (req.query || {});
  if (!['GET', 'POST'].includes(req.method)) return res.status(405).end();
  if (!linkValid(src.d, src.k)) return res.status(401).json({ error: 'This link is not valid' });
  try {
    const { openDeals } = await import('../lib/briefs.js');
    const deal = (await openDeals({ withClosed: true })).find((x) => x.id.replace(/-/g, '') === src.d);
    if (!deal) return res.status(404).json({ error: 'This video is no longer open' });
    const view = (miss) => ({ brand: deal.brand, creator: deal.creator, repost: !!miss.repost, codes: miss.codes, links: miss.links, days: miss.days, done: !miss.codes.length && !miss.links.length });
    if (req.method === 'GET') return res.status(200).json(view((await stateOf(deal)).miss));

    const codes = {}, links = {}, problems = {};
    const old = repostPending(deal) || (await stateOf(deal)).miss.old ? Object.values(postLinks(deal.postedLinks)) : [];
    for (const [k, v] of Object.entries(src.codes || {})) {
      const t = String(v || '').trim(); if (!t) continue;
      if (![...PLATFORMS.map((p) => p.name), 'Any'].includes(k)) continue;
      const share = /^https:\/\/ads\.google\.com\/\S+$/i.test(t);
      if (t.length < 8 || t.length > 400 || /\s/.test(t) || (/^https?:/i.test(t) && !share)) problems[`code-${k}`] = "That doesn't look like an ad code. Copy it again from the app.";
      else codes[k] = t;
    }
    for (const [k, v] of Object.entries(src.links || {})) {
      const t = String(v || '').trim(); if (!t) continue;
      const p = PLATFORMS.find((x) => x.name === k); if (!p) continue;
      if (t.length > 400 || !p.url.test(t) || /\s/.test(t)) problems[`link-${k}`] = `That isn't a ${k} link.`;
      else if (old.some((o) => o.split('?')[0].replace(/\/$/, '') === t.split('?')[0].replace(/\/$/, ''))) problems[`link-${k}`] = 'That is the old post. Paste the link of the new one.';
      else links[k] = t;
    }
    if (Object.keys(problems).length) return res.status(400).json({ problems });
    if (!Object.keys(codes).length && !Object.keys(links).length) return res.status(400).json({ error: 'Nothing was filled in yet' });
    const { miss, sent } = await received(deal, { codes, links });
    try { const { discord } = await import('../lib/briefs.js'); const left = [...miss.links.map((x) => `${x} link`), ...miss.codes.map((x) => (x === 'Any' ? 'ad codes' : `${x} code`))]; await discord(`📎 **${deal.creator} filled in the ${deal.brand} codes page**\n• ${left.length ? `Still missing: ${left.join(', ')}` : sent ? `Everything is in, ${sent === 'in the invoice email' ? 'it goes in the invoice email' : 'the email to the brand is on its way'}` : 'Everything is in'}`, 'pm'); } catch { /* saved anyway */ }
    return res.status(200).json(view(miss));
  } catch (e) { console.error('codes page', e.message); return res.status(502).json({ error: "That didn't save. Please try again in a minute." }); }
}
