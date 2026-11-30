// Runs the test suite with every live credential and webhook removed from the environment.
// Bug hunter, Nov 30: the Vercel build ("vercel-build") runs the tests with production's env, and a few tests stub fetch
// only for Anthropic and Gemini. The PM's alerts are fire-and-forget (quotaAlert in lib/gemini.js, fallbackNotice in
// lib/claude.js), so they finished after the test had put the real fetch back and, with NOTION_TOKEN and
// DISCORD_PM_WEBHOOK set, wrote real AGENT LOG rows and posted "Gemini free quota used up: brand emails are waiting" and
// "Claude API unavailable" to #pm (and WhatsApp) seconds after every production deploy (Nov 27 16:46, Nov 28 08:46,
// Nov 29 10:08, Nov 30 04:12 UTC), although no brand email was waiting. Tests never need a live secret.
import { spawnSync } from 'node:child_process';
import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

// Anything that can reach a live service: tokens, keys, secrets, passwords, webhooks and the hook URLs n8n listens on.
export const LIVE = /(TOKEN|SECRET|PASSWORD|WEBHOOK|API_KEY|_KEYS?$|^N8N_|^WA_|^DISCORD_|^NOTION_|^ZERNIO|^LINKS_SUPABASE|^GITHUB_)/i;

// Pure: the environment the tests run in. Keeps PATH, HOME and the like; drops every live credential; switches the AI
// route env vars off so the build tests the code and not the live pause (see test/build-env-hermetic.test.js).
export function hermeticEnv(env = process.env) {
  const out = {};
  for (const [k, v] of Object.entries(env)) if (!LIVE.test(k)) out[k] = v;
  return { ...out, GEMINI_API_KEY: '', PM_AI_PROVIDER: '', AI_PAUSED_UNTIL: 'off' };
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  const dir = path.dirname(fileURLToPath(import.meta.url));
  const files = fs.readdirSync(dir).filter((f) => f.endsWith('.test.js')).sort().map((f) => path.join(dir, f));
  const r = spawnSync(process.execPath, ['--test', ...files], { stdio: 'inherit', env: hermeticEnv() });
  process.exit(r.status ?? 1);
}
