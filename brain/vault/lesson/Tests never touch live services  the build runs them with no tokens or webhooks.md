---
type: lesson
---
When: Any test run, above all the Vercel production build, which inherits production's env vars
Do: Run the suite through test/run-hermetic.mjs (npm test and vercel-build both do), which drops every token, key, secret, webhook and WA/N8N/Discord/Notion variable. A test that stubs fetch must not leave fire-and-forget work running after it restores fetch.
Never: Never let a test run see NOTION_TOKEN, DISCORD_*_WEBHOOK, WA_TOKEN or ANTHROPIC_API_KEY, and never trust an alert that fires seconds after a deploy without checking what ran.
Seen 1 time(s). Source: System check.

## Links
- [[PM lessons  Other]]
