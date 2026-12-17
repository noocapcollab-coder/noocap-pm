// GET /api/outliers -> Instagram outlier scraper picks, approvals per client and best source accounts
// Data comes from the noocap-outlier-scraper Cloudflare Worker (/stats), which reads the OUTLIER INBOX in Notion (Harsh, Dec 18)
import { checkAuth } from '../lib/auth.js';

export const config = { maxDuration: 30 };

export default async function handler(req, res) {
  if (!checkAuth(req)) return res.status(401).json({ error: 'Wrong or missing password' });
  res.setHeader('Cache-Control', 'no-store');
  if (req.method !== 'GET') return res.status(405).json({ error: 'GET only' });
  const base = process.env.OUTLIER_WORKER_URL;
  const key = process.env.OUTLIER_STATS_KEY;
  if (!base || !key) return res.status(503).json({ error: 'The outlier scraper is not connected yet (OUTLIER_WORKER_URL and OUTLIER_STATS_KEY in Vercel)' });
  try {
    const r = await fetch(`${base}/stats?key=${encodeURIComponent(key)}`);
    const j = await r.json().catch(() => ({}));
    if (!r.ok) return res.status(502).json({ error: /notion/i.test(j.error || '') && /401|unauthorized/i.test(j.error || '') ? 'The outlier scraper has no working Notion key yet. Add NOTION_TOKEN to it in Cloudflare.' : (j.error || `Outlier scraper answered ${r.status}`) });
    return res.status(200).json(j);
  } catch (e) { return res.status(502).json({ error: String(e.message || e).slice(0, 300) }); }
}
