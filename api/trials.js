// GET /api/trials -> Instagram trial reels posted through Zernio, per creator (?fresh=1 skips the 10 min cache)
// POST /api/trials { action: 'check' | 'post', accountId, creator, link, caption, gapHours, allowNoMagnet } -> add a trial
// reel from a Drive link (Harsh, Nov 30)
import { trialsData, trialCheck, trialPost } from '../lib/trials.js';
import { checkAuth, checkEditorKey } from '../lib/auth.js';

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  // Harsh's password, or the editors' Trial reels key (this endpoint only)
  if (!checkAuth(req) && !checkEditorKey(req)) return res.status(401).json({ error: 'Wrong or missing password' });
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'POST') {
      const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      const args = { accountId: String(b.accountId || ''), creator: String(b.creator || ''), link: String(b.link || ''), caption: String(b.caption || ''), gapHours: [1, 2, 3].includes(Number(b.gapHours)) ? Number(b.gapHours) : 2, allowNoMagnet: !!b.allowNoMagnet };
      if (!args.accountId) return res.status(400).json({ error: 'Pick the creator' });
      if (b.action === 'post') return res.status(200).json(await trialPost(args));
      return res.status(200).json(await trialCheck(args));
    }
    if (req.method !== 'GET') return res.status(405).json({ error: 'GET or POST' });
    return res.status(200).json(await trialsData({ fresh: req.query?.fresh === '1' }));
  } catch (e) { return res.status(502).json({ error: String(e.message || e).slice(0, 300) }); }
}
