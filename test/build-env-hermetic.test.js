import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';

// Bug hunter, Nov 20: ff42ec3 made geminiFirst() follow anthropicPaused(). Vercel has AI_PAUSED_UNTIL=Dec 1 set, and the
// production build runs the tests with Vercel's env, so three AI-routing tests failed there (they passed locally) and
// the deploy went to ERROR, leaving production on the previous commit. Both test scripts must clear every env var that
// switches the AI route, so the build tests the code and not the live pause.
// Bug hunter, Nov 30: the build also handed the tests production's NOTION_TOKEN and Discord/WhatsApp credentials, so
// fire-and-forget alerts from the Gemini/Claude fallback tests posted false "brand emails are waiting" alerts to #pm
// after every deploy. Both scripts now run through test/run-hermetic.mjs, which drops every live credential.
test('npm test and the Vercel build both run the tests through the hermetic runner', () => {
  const pkg = JSON.parse(fs.readFileSync(new URL('../package.json', import.meta.url), 'utf8'));
  for (const name of ['test', 'vercel-build']) assert.match(pkg.scripts[name], /node test\/run-hermetic\.mjs/, `${name} uses the hermetic runner`);
});

test('the hermetic env clears the AI route switches and every live credential, and keeps the rest', async () => {
  const { hermeticEnv } = await import('./run-hermetic.mjs');
  const env = hermeticEnv({
    PATH: '/usr/bin', HOME: '/root', NODE_ENV: 'production',
    GEMINI_API_KEY: 'g', PM_AI_PROVIDER: 'gemini', AI_PAUSED_UNTIL: '2026-12-01',
    NOTION_TOKEN: 'secret_x', DISCORD_PM_WEBHOOK: 'https://discord/x', DISCORD_SCRIPTS_WEBHOOK: 'h', DISCORD_LOG_WEBHOOK: 'h', DISCORD_BOT_TOKEN: 't',
    WA_TOKEN: 'w', WA_PHONE_ID: '1', WA_NUMBERS: '91...', ANTHROPIC_API_KEY: 'sk-ant', N8N_SEND_WEBHOOK: 'https://n8n/x', N8N_API_KEY: 'k',
    PM_HOOK_SECRET: 's', CRON_SECRET: 'c', PM_PASSWORD: 'p', GITHUB_TOKEN: 'gh', ZERNIO_API_KEY: 'z', LINKS_SUPABASE_KEY: 'l', BOARDS_KEY: 'b',
  });
  assert.equal(env.GEMINI_API_KEY, '');
  assert.equal(env.PM_AI_PROVIDER, '');
  assert.equal(env.AI_PAUSED_UNTIL, 'off');
  for (const k of ['NOTION_TOKEN', 'DISCORD_PM_WEBHOOK', 'DISCORD_SCRIPTS_WEBHOOK', 'DISCORD_LOG_WEBHOOK', 'DISCORD_BOT_TOKEN', 'WA_TOKEN', 'WA_PHONE_ID', 'WA_NUMBERS', 'ANTHROPIC_API_KEY', 'N8N_SEND_WEBHOOK', 'N8N_API_KEY', 'PM_HOOK_SECRET', 'CRON_SECRET', 'PM_PASSWORD', 'GITHUB_TOKEN', 'ZERNIO_API_KEY', 'LINKS_SUPABASE_KEY', 'BOARDS_KEY']) {
    assert.ok(!(k in env), `${k} is removed`);
  }
  assert.equal(env.PATH, '/usr/bin');
  assert.equal(env.HOME, '/root');
  assert.equal(env.NODE_ENV, 'production');
});

test('the tests themselves run without a live Notion token or #pm webhook', () => {
  if (!process.env.NODE_TEST_CONTEXT) return; // only meaningful under the runner
  assert.ok(!process.env.NOTION_TOKEN, 'NOTION_TOKEN is not visible to the tests');
  assert.ok(!process.env.DISCORD_PM_WEBHOOK, 'DISCORD_PM_WEBHOOK is not visible to the tests');
});
