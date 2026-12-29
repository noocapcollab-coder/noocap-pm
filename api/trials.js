// GET /api/trials -> Instagram trial reels posted through Zernio, per creator (?fresh=1 skips the 10 min cache)
// POST /api/trials { action: 'check' | 'post', accountId, creator, link, caption, gapHours, allowNoMagnet } -> add a trial
// reel from a Drive link (Harsh, Nov 30)
// GET /api/trials?cron=1 -> the hourly winner check (Vercel cron; &dry=1 lists without saving or alerting)
// POST { action: 'winner', key, status: 'Pushed' | 'Skipped' | 'Push now' } -> Harsh only, never the editors' link (Dec 28)
import { trialsData, trialCheck, trialPost } from '../lib/trials.js';
import { winnersBoard, checkWinners, setWinner } from '../lib/trialwinners.js';
import { checkAuth, checkEditorKey } from '../lib/auth.js';
import { cronAllowed, hookAllowed } from '../lib/hook.js';

export const config = { maxDuration: 60 };

export default async function handler(req, res) {
  if (req.method === 'GET' && req.query?.cron === '1') {
    if (!cronAllowed(req) && !hookAllowed(req)) return res.status(401).json({ error: 'Not allowed' });
    try { return res.status(200).json(await checkWinners({ data: await trialsData({ fresh: true }), dry: req.query?.dry === '1' })); } catch (e) {
      console.error('trial winners', e.message);
      return res.status(500).json({ error: String(e.message || e).slice(0, 300) });
    }
  }
  // Harsh's password, or the editors' Trial reels key (this endpoint only)
  if (!checkAuth(req) && !checkEditorKey(req)) return res.status(401).json({ error: 'Wrong or missing password' });
  res.setHeader('Cache-Control', 'no-store');
  try {
    if (req.method === 'POST') {
      const b = typeof req.body === 'string' ? JSON.parse(req.body || '{}') : req.body || {};
      if (b.action === 'winner') {
        if (!checkAuth(req)) return res.status(403).json({ error: 'Only Harsh can mark a trial reel as pushed' });
        return res.status(200).json(await setWinner({ key: String(b.key || ''), status: String(b.status || ''), views: Number(b.views) || null, load: () => trialsData() }));
      }
      const args = { accountId: String(b.accountId || ''), creator: String(b.creator || ''), link: String(b.link || ''), caption: String(b.caption || ''), gapHours: [1, 2, 3].includes(Number(b.gapHours)) ? Number(b.gapHours) : 2, allowNoMagnet: !!b.allowNoMagnet };
      if (!args.accountId) return res.status(400).json({ error: 'Pick the creator' });
      if (b.action === 'post') return res.status(200).json(await trialPost(args));
      return res.status(200).json(await trialCheck(args));
    }
    if (req.method !== 'GET') return res.status(405).json({ error: 'GET or POST' });
    const data = await trialsData({ fresh: req.query?.fresh === '1' });
    // the trial numbers still show when the winners list can't be read
    const winners = await winnersBoard(data).catch((e) => ({ error: String(e.message || e).slice(0, 200) }));
    return res.status(200).json({ ...data, winners, canPush: checkAuth(req) });
  } catch (e) { return res.status(502).json({ error: String(e.message || e).slice(0, 300) }); }
}
