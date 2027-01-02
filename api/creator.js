// A creator's private dashboard data (creator.html?k=<key>). The key decides the creator; anything else gets 401.
import { creatorForDashKey, creatorDash } from '../lib/creatordash.js';
import { feedAllowed, contentosFeed } from '../lib/contentosfeed.js';

export default async function handler(req, res) {
  res.setHeader('Cache-Control', 'no-store');
  res.setHeader('X-Robots-Tag', 'noindex');
  // Content OS asking for one creator's posts, followers and monthly revenue (its own secret, never a page)
  if (req.method === 'GET' && req.headers?.['x-contentos-key']) {
    if (!feedAllowed(req.headers['x-contentos-key'])) return res.status(401).json({ error: 'Not allowed' });
    try { const d = await contentosFeed(String(req.query?.for || ''), { fresh: req.query?.fresh === '1' }); return d ? res.status(200).json(d) : res.status(404).json({ error: 'No feed for this creator' }); }
    catch (e) { console.error('contentos feed', e.message); return res.status(502).json({ error: 'Could not load right now' }); }
  }
  const creator = req.method === 'GET' ? creatorForDashKey(req.query?.k) : null;
  if (!creator) return res.status(401).json({ error: 'This link is not valid' });
  try { return res.status(200).json(await creatorDash(creator, { fresh: req.query?.fresh === '1' })); }
  catch { return res.status(502).json({ error: 'Could not load right now, try again in a minute' }); }
}
