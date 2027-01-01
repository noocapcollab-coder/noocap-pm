# PM lessons: Other

Mistakes the PM made once and the rule that came out of each.

## A test bank run where many cases could not run has not checked the commit
When: The test bank gate runs after a new commit or lesson and some cases error out (timeout, model or quota failure)
Do: Count a run as partial when errored cases reach 10% of the bank (at least 3), so the gate runs again and starts with the cases that errored
Never: Never log a gate run as a complete check of a commit or lesson when a large share of its cases never ran
Seen 1 time(s). Source: System check.
## The test bank only scores drafts production would actually write
When: A test bank writer case is run for a kind (Invoice, Posted links, Payment chase, Follow-up...) whose production path has its own gate before the draft is written
Do: Mirror the production gate in heartbeatSkip (lib/testbank.js) so the case is skipped exactly when production would not draft, e.g. a final invoice while a platform the deliverables name has no live link (draftsToEmail/platformChecks)
Never: Never report a case as broken by a commit or a lesson when production would not have written that draft, because a false regression switches a good lesson off or tells the system check to undo a good commit
Seen 1 time(s). Source: System check.
## The test bank records its verdict before slow Notion write-backs
When: A test bank or gate run is close to the 300 s function limit
Do: Log the verdict first, then write case results back only while there is 30 s of room
Never: Never let per-case write-backs run before the verdict is logged
Seen 1 time(s). Source: System check.
## A step skipped for lack of time is a failure, even when the run says OK
When: Any automation run that stops early or skips a step
Do: Count skipped steps and tell Harsh when the same step is skipped 5 runs in a row
Never: Show a run as OK while invoices or follow-ups are being skipped every time
Seen 1 time(s). Source: Harsh correction.
## Former team members are never named: say 'the script writer'
When: Dec 24, 2026
Do: Refer to whoever writes scripts as 'the script writer' in every message, ping, note and log
Never: Name a person who has left NOOCAP anywhere the PM writes
Seen 1 time(s). Source: Harsh correction.
## The test bank only switches off a new lesson that could have reached the broken case
When: the test bank gate finds regressions after a new lesson
Do: Blame only a fresh lesson that lessonsFor would have put in the prompt of a case that broke; leave others on and treat the failure as model noise or a code issue.
Never: Switch off every lesson created since the last run because unrelated writer or reader cases failed.
Seen 3 time(s). Source: System check.
## No heartbeat step starts work it can't finish before the 250 s hard stop
When: A heartbeat step (Invoices, billing asks, pay links, wiki) is reached late in a tick
Do: Check the clock between units of work, stop starting new units past the hard-late point (215 s) and leave the rest for the next tick; set report.now before each step so a hard stop names it
Never: Never let a step run 'overtime' with no ceiling, and never leave a step unnamed so a Partial run says 'after Deal emails' with no clue
Seen 1 time(s). Source: System check.
## Every heartbeat step that loops over slow work checks the clock inside the loop
When: Adding or changing a heartbeat step that loops over pages, deals or model calls
Do: Pass the heartbeat's late() into the step and stop before the next item once it is true, so the next tick picks up the rest; record the step's real duration
Never: Check the clock only once before a loop of model calls or Notion writes and let it run into the 250 s hard stop
Seen 1 time(s). Source: System check.
## The test bank judges an old email against how the deal stood then, never today's wiki status
When: The test bank replays a saved brand email from an earlier point in a deal that has since moved on
Do: Give the writer the brand wiki without its DEALS and OPEN NOW sections (stableWiki), keeping who the brand is, how they work and WATCH OUT
Never: Let today's OPEN NOW steer a reply to an old email and then switch off the newest lessons as if they caused it
Seen 1 time(s). Source: System check.
## A tapped number on the #todo checklist must tick the task within minutes
When: Harsh or Pratham taps a number under their founder to-do checklist on Discord
Do: Run the tap check on its own fast schedule (every 2 minutes from the boards cron), never as the last step of a long job
Never: Never put a job people wait on at the end of the heartbeat, where the 250s stop cuts it off
Seen 1 time(s). Source: Harsh correction.
## A decision to leave an email for Harsh is logged as info, never as a runtime error
When: Code deliberately skips drafting (Harsh already asked on WhatsApp, a why-question, a promise-only or hollow draft)
Do: Throw a HeldForHarsh (or log with console.log) so Vercel's runtime-error list only shows real failures
Never: Use console.error for an intended hand-off, which buries real errors in the monitoring
Seen 1 time(s). Source: System check.
## A step the heartbeat skipped is a skip, never a draft
When: Writing the heartbeat report that becomes the PM RUNS row
Do: Put 'not sent' and 'no email' notes in report.skipped
Never: Never push a note about something NOT sent into report.drafts, because the Runs page shows it as 'Drafted N'
Seen 1 time(s). Source: System check.
## The test bank checks a draft with the same guards and sources production uses
When: Scoring a writer case in the test bank (lib/testbank.js runWriter)
Do: Run checkDraft with the same sources createDraft would give that kind (brand email + deal for a Reply, selfSendPriceSources for Script, Follow-up, Tool access, Draft video), so a draft production would hold for Harsh counts as held
Never: Never score a draft as a repeated mistake when production's made-up price or code guard would have held it, and never report a commit that didn't touch the writer as BROKEN for it
Seen 1 time(s). Source: System check.
## A bare link on WhatsApp names no deal
When: Harsh sends or forwards only a link on WhatsApp, with no words
Do: Read the link's title, say what it is (a contract to sign, a brief, a post) and ask Harsh which deal it's for and what to do
Never: Never draft a brand email from it by guessing the deal from the alerts above it, and never redraft a reply Harsh just rejected as not needed
Seen 1 time(s). Source: Harsh correction.
## An n8n edit isn't live until it is published
When: Changing any n8n workflow through the MCP (update_workflow saves a draft)
Do: Call publish_workflow right after update_workflow, then check the workflow's active version matches the draft
Never: Never tell Harsh an n8n change is done while it is only saved as a draft
Seen 1 time(s). Source: Harsh correction.
## Tests never touch live services: the build runs them with no tokens or webhooks
When: Any test run, above all the Vercel production build, which inherits production's env vars
Do: Run the suite through test/run-hermetic.mjs (npm test and vercel-build both do), which drops every token, key, secret, webhook and WA/N8N/Discord/Notion variable. A test that stubs fetch must not leave fire-and-forget work running after it restores fetch.
Never: Never let a test run see NOTION_TOKEN, DISCORD_*_WEBHOOK, WA_TOKEN or ANTHROPIC_API_KEY, and never trust an alert that fires seconds after a deploy without checking what ran.
Seen 1 time(s). Source: System check.
## A test bank run that ran out of time has not checked the commit or lesson
When: The test bank gate stops at its time budget before every case has run
Do: Mark the run partial, run the gate again after the lesson gap, and start with the least recently run cases
Never: Never treat a run that skipped cases as proof a new lesson or commit broke nothing
Seen 1 time(s). Source: System check.
## The test bank only scores emails the heartbeat would really draft
When: Running a Writer case in the test bank
Do: Apply the heartbeat's own gates first: a follow-up is drafted only when the brand has been silent since our newest email, so a Follow-up case whose email is the brand's newest message counts as not drafted. A Tool access email is never AI-written: score the fixed template, and skip the case when the brand shared an account or our earlier email in the thread already asked for access on noocaptools.
Never: Score a follow-up written over the brand's own unanswered email as a regression, or mark a commit for undoing because of it.
Seen 2 time(s). Source: System check.
## An AI outage (Claude or Gemini busy, out of quota, hanging) never counts as a failed try on an email
When: An Inbox or Leads email fails because the AI model is unavailable, including Gemini standing in for Claude (503 high demand, 429 quota, timeout)
Do: Leave the email unread and retry it on the next sweep; only errors about the email itself count towards giving up after 3 tries
Never: Give up on a brand email or ask Harsh to handle it by hand because the AI was busy
Seen 1 time(s). Source: System check.
## The test bank scores reader cases the way the inbox really handles them
When: A reader fix lives in handleInboxEmail (a stage-based correction) instead of in the reader prompt
Do: Apply the same correction in the test bank's runReader (readerStageFixes) so the case shows fixed once production is fixed
Never: Never leave a case reported as not fixed or broken when production already handles it, because false results switch lessons off or mark commits for undoing
Seen 2 time(s). Source: System check.
## The test bank judges only drafts the heartbeat would really write
When: A writer case in the PM TEST BANK covers an email the heartbeat stops before writing (a gate like liveLinkOwed)
Do: Run the heartbeat's own gates before scoring a writer case, and score a gated case as not drafted
Never: Report a case as broken for a draft production never makes, because that switches lessons off and marks good commits for undoing
Seen 2 time(s). Source: System check.
## A once-a-day heartbeat job must respect the time budget
When: Adding or reviving a heartbeat job that loops over every card, deal or folder
Do: Check late() inside the loop, work in small parallel batches and let the next run pick up the rest
Never: Loop over every live card with one network call each and no time check inside the heartbeat
Seen 1 time(s). Source: System check.
## An hourly heartbeat job must sit on a tick that has time left
When: Adding or moving a once-an-hour or once-a-day job in lib/heartbeat.js
Do: Gate jobs that run after the Invoices step with hourlyTailTick(tickMin), where tickMin is the minute the tick STARTED (read once from T0), and check PM RUNS steps show the job actually running
Never: Gate a job at the end of the tick on minute < 10 (the :04 tick, always out of time), and never read new Date().getUTCMinutes() when the step is reached: the :14 tick reaches its tail at minute 16
Seen 2 time(s). Source: System check.
## Tests must not read live Vercel env vars
When: Adding code that reads a Vercel env var (AI_PAUSED_UNTIL, PM_AI_PROVIDER, GEMINI_API_KEY and the like) on a path the tests exercise
Do: Clear or pin that env var in both the npm test and vercel-build scripts, and run the tests once with the live value set before pushing
Never: Never let a test pass locally but depend on an env var that is set differently on Vercel, because a failed build leaves production on the old commit silently
Seen 1 time(s). Source: System check.
## One alert, one post, however many PM copies are running
When: Any alert to #pm-alerts or WhatsApp, including the Claude-down notice
Do: Write a claim row first, wait a few seconds, re-read the claims and post only if ours is the earliest (ties go to the smallest page id)
Never: Never post an alert just because the log showed nothing a moment ago, since several Vercel copies check at the same second and all post
Seen 1 time(s). Source: Harsh correction.
## A system alert goes out once, not once per copy of the PM
When: The PM wants to tell Harsh about a lasting condition (Claude out, Gemini in use, a key failing)
Do: Check the AGENT LOG for the same alert in the last hours before posting, and log it when posting, so every Vercel instance shares the one record
Never: Never rely on an in-memory 'already sent' flag: each Vercel instance starts fresh, so the alert repeats on every cold start
Seen 1 time(s). Source: Harsh correction.
## An AI outage error keeps its root cause at the front, so cut error text still raises the right alert
When: Both Claude and the Gemini fallback fail and the error text is cut before it is logged or checked for alerts
Do: Put the first provider's reason (Claude's spend limit, no credit) at the start of the combined error, so every slice still shows it and the spend-limit alert to Harsh fires once
Never: Never append the root cause after a long provider body; api/inbox.js and api/leads.js cut errors to 300 characters and the alert then never fires
Seen 1 time(s). Source: System check.
## When every AI provider fails, the error must say why each one failed
When: An AI call falls back from Claude to Gemini and Gemini fails too
Do: Keep Claude's own error next to Gemini's in the thrown message, so PM RUNS shows the real cause and the spend-limit alert can fire
Never: Throw only the last provider's error and hide why Claude was out
Seen 1 time(s). Source: System check.
## A test bank run must finish inside Vercel's 300 s limit
When: Running the test bank (/api/daily) after a commit, a new lesson or at night
Do: Stop starting cases at 170 s and give up on any single case after 55 s, counting it as not run, so the last batch and the write-back always fit.
Never: Start cases right up to the limit with no cap per case, so a slow model call gets the whole run killed and its results lost.
Seen 1 time(s). Source: System check.
## Never repeat an action that posts or sends
When: Testing or triggering a hook that posts to Discord, WhatsApp or email
Do: Wait until the new deployment is READY, dry-run first, then call it once.
Never: Never call a sending hook in a retry or polling loop.
Seen 1 time(s). Source: Claude.
## When the AI can't run, Harsh hears it once, straight away
When: Claude calls fail with a spend limit or no credit ("You have reached your specified API usage limits", "credit balance")
Do: Send one ⚠️ alert that brand emails are not being read and that the spend limit needs raising at console.anthropic.com, then keep the emails unread so they are processed once it is raised
Never: Never keep retrying emails for hours without telling anyone; never mark them as handled
Seen 2 time(s). Source: System check.
