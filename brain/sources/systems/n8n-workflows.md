# n8n automations (NOOCAP)

n8n runs on Railway and connects Notion, Gmail, Discord and the [[NOOCAP PM]]. Inactive old ones are left out.

## Outreach · Gmail
Active. Sends outreach emails from harshkoli201@gmail.com and reads its inbox for replies, called by the NOOCAP PM.

## PM · Heartbeat
Off. Old trigger for the PM heartbeat; used manually to fire PM jobs.

## PM · Send Email
Active. Sends the PM's approved emails from the creators' inboxes.

## NOOCAP Pipeline Editor Ping Version 2
Active. Pings editors on Discord when a video is assigned.

## NOOCAP — EDIT TRACKER watcher (Review / Changes / To Post)
Active. Watches EDIT TRACKER: fires the Review, Changes and To Post editor alerts once each, and asks the PM to email the cut when a row is set to Send to Brand.

## NOOCAP — Done in thread → In Review
Active. When an editor says done in the video's Discord thread, moves the video to In Review.

## NOOCAP — Done in post thread → Posted + board 10- To Post
Active. Marks videos posted from the Discord post thread and moves the board card.

## Discord Script Pings
Active. Posts new scripts to Discord.

## NOOCAP — Changes → Editor Channel Thread
Active. Sends change requests to the editor's Discord thread.

## NOOCAP — Automation failed alerts
Active. Sends a Discord alert whenever any NOOCAP n8n workflow fails, with the step, error and a link to the run.

## NOOCAP — Edit progress in video thread
Active. Posts the editor's progress (started, Claude render done, sent for review, revisions) from the brief page into the video's Discord thread.

## NOOCAP — Leave Requests to Discord / Leave Decision to Discord
Active. Team leave requests and decisions posted to Discord.

## NOOCAP Discord new video needed
Active. Alerts when a creator needs a new video.

## PM · Chris inbox
Active. Every 3 minutes sends new emails from Chris's brand inbox to the PM (/api/leads).

## PM · Inbox / PM · Inbox v2 (sweep)
Active. Every 3 minutes sends new brand emails from the noocapcollab inbox to the PM (/api/inbox).

## NOOCAP · Contract sweep (weekly)
Active. Every Sunday 9:30 IST finds contract emails from the last 30 days in noocapcollab and Chris's inbox and hands them to the PM, which adds any contract missing from CONTRACTS.

## PM · Drive
Active. Moves files between Google Drive and the PM.

## NOOCAP — Check-up report to Discord
Active. Receives the scheduled Claude check-up summary and posts it into the NOOCAP alerts Discord channel.

## NOOCAP — To Post → Editor Channel Thread (fixed)
Active. Tells the editor thread a video is ready to post.

## Final Review System
Active. Final review step before a video goes to the brand or creator.

## Lead magnet link lookup
Active. ManyChat calls this webhook to get the latest lead magnet link for a client (?client=lindsay).

## Content OS · YouTube sync / Instagram + Facebook + TikTok sync
Active. Pulls creators' social video stats into Content OS.

## NOOCAP — PM watchdog (is Vercel up?)
Active. Every 15 minutes checks the PM on Vercel is answering and its heartbeat ran in the last 35 minutes; posts to Discord alerts once if not, and again when it's back.

## NOOCAP — Reel intake (DM → Notion card)
Active. Called by Hooked (@harshhh__ai) when Pratham shares a reference reel for a creator: makes the card on that creator's Notion board (title, REF, transcript, 3- Transcript, PERSONAL) and returns its link.

## Reel intake (Instagram → creator board)
Active. Pratham's reference reels DMed to @harshhh__ai are transcribed by the DM app, which calls this; it asks the PM to make the card at 3- Transcript on the creator's board. Only the reel-intake action can pass.

## Posted videos to #manychat
Active. The PM's board sync calls this when a card moves to 12- Posted, and the Discord bot posts the Notion link, creator, time, keyword and lead magnet in #manychat.

## NOOCAP — Editor Auto-Assign (suggest mode)
Active. Every 10 minutes, Monday to Saturday 9 AM to 8 PM IST, finds ready videos with no editor on every client dashboard and logs who should get each one (leave, daily caps, Creator Routing) to the Assignment Log in Notion. Suggest mode, so the dashboards are left untouched.

## NOOCAP — Editor Auto-Assign
Active. Every 10 minutes Mon to Sat, 9 AM to 6 PM IST, assigns ready videos to Prabal, Sumith and Prateek from EDIT TRACKER load, leave and daily limits, logs each pick, resends missed pings, and posts a morning plan, a 2 PM check and problems to Discord.

## NOOCAP — PM watchdog (is Vercel up?)
Active. Every 15 minutes checks the PM on Vercel is answering and its heartbeat ran in the last 35 minutes; posts to Discord alerts once if not, and again when it's back.

## Reel intake (Instagram → creator board) / NOOCAP — Reel intake (DM → Notion card)
Active. Pratham's reference reels DMed to @harshhh__ai are transcribed by Hooked and turned into a card at 3- Transcript on the creator's Notion board, through the PM.

## Posted videos to #manychat
Active. When a card moves to 12- Posted, the PM's board sync calls this; the bot posts it in #manychat, opens a thread, and 2 minutes later says whether Hooked attached the lead magnet.

## Hooked alerts to Discord
Active. Receives "something broke" alerts from the Hooked DM app and posts them into the #pm-alerts Discord channel.

## Lead magnet link lookup
Active. ManyChat calls this webhook to get the latest lead magnet link for a client (?client=lindsay).

## Content OS · YouTube sync / Instagram + Facebook + TikTok sync
Active. Sync creators' published content and stats from the platforms into Content OS.

## Final Review System
Active. Older final-review automation for finished videos.
