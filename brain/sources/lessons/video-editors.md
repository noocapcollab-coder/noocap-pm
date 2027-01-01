# PM lessons: Video & editors

Mistakes the PM made once and the rule that came out of each.

## A brand asking whether the approved video is live yet is a posting chase, not video feedback
When: The video is already approved (row To Post or Posted) and the brand writes again only to ask if it is published yet or to publish it soon
Do: Read it as brand_reply: leave the row, its Brand Feedback and Revisions as they are, and ask Harsh once for the live link and any ad code the approval asked for, with the brand's deadline
Never: Never call it video_feedback, never touch the tracker row or ping the editor with CHANGES, and never tell the brand it is live without the real post link
Seen 4 time(s). Source: System check.
## When a brand asks for more platforms, they go on the deal, and one video's notes never move another video's card
When: A brand emails change notes for one video, or asks us to post a video on another platform
Do: Move only the card of the video the notes are about. Add the platforms the brand asked for to the deal's Platforms so Post On follows on every card, and tell Harsh.
Never: Never move a live video's card back to 8- Changes because of notes on another video, and never leave a platform ask as a card note only.
Seen 1 time(s). Source: Harsh correction.
## A brand chasing the revised cut has sent no new notes
When: The brand already sent change notes on a cut and now writes only to hurry us ("please send the revised version as soon as possible", "if the deadline is missed the collaboration will be cancelled")
Do: Leave the tracker row's Brand Feedback and Revisions as they were so the editor keeps the real notes, tell Harsh once that the brand is waiting with its deadline, and let him give the delivery time
Never: Never read a chase as video_feedback, never overwrite the brand's earlier notes with it, never bump Revisions or send the editor a CHANGES REQUESTED alert whose 'What to fix' is only the chase
Seen 1 time(s). Source: System check.
## The Approval Note never carries money: invoice, billing and amount lines stay off the editor's APPROVED alert
When: A brand approves a cut and in the same email asks for the invoice, gives a billing entity or names an amount
Do: Put only the publishing steps in the Approval Note (post date or window, caption, code, link, which version, what to send back after posting); the invoice and billing details stay on the deal
Never: Write an invoice, billing name, amount, rate or payment line into the Approval Note, which is posted to the editor on Discord
Seen 1 time(s). Source: System check.
## An editor ping that dies on a Notion rate limit leaves the editor without the video
When: The n8n editor ping (NOOCAP Pipeline Editor Ping Version 2) runs while Notion is rate limiting the workspace
Do: Every Notion node in the editor ping retries 5 times 5 s apart. After any failed run, check whether the Discord ping went out and whether the EDIT TRACKER row exists, and repair the missing half only (a row with the thread already opened, or a fresh ping when nothing went out).
Never: Never re-fire the whole ping for a video whose Discord thread already opened: that posts the editor a second NEW VIDEO message.
Seen 1 time(s). Source: System check.
## One video finishing never moves another video of the same brand
When: A video in the edit tracker is marked Posted and its board card has to catch up
Do: Move only the card the tracker row names (its Video ID). A sponsor video goes to To Post only after the brand approves that video.
Never: Never match a card by a similar name when the row already names its card.
Seen 1 time(s). Source: Harsh correction.
## A changes ack never promises '1 to 2 working days' when the agreed go-live is today or tomorrow
When: Brand sends small fixes on a cut and the deal's agreed go-live date or the card's POST DATE is today or tomorrow
Do: Send the fixes to the editor with the go-live date as the deadline, keep the ack free of any delivery time (thank them and say the fixes are with the editor), and ask Harsh once on WhatsApp whether the date holds or the brand gets a new one
Never: Send the fixed '1 to 2 working days' ack that quietly moves an agreed go-live date without Harsh deciding
Seen 2 time(s). Source: System check.
## A sponsor cut goes to the brand before it can reach To Post
When: A SPONSOR video's EDIT TRACKER row is In Review and the brand has never been sent the cut (Sent To Brand At empty), even if its board card already sits at 10- To Post or 11- Ready
Do: Leave the row In Review for Harsh's check so the cut goes to the brand (Send to Brand). If the card is at 10 before the brand saw anything, the card is wrong, not the row.
Never: Never move such a row to To Post or send the editor an APPROVED alert: only the brand approves a sponsor video for posting.
Seen 1 time(s). Source: System check.
## A brand video is Posted only when every platform has its live link
When: A brand deal's video card is moved to 12- Posted
Do: Check that every platform in the deal has a live post link. Look on the card and in the creator's own feeds first, and tell Harsh which platforms are missing.
Never: Move the deal to Posted, email the links or raise the invoice while a platform has no live post. A brand's Drive file is never a post link.
Seen 1 time(s). Source: Harsh correction.
## A disconnected social account must be reported the same hour
When: An account used for auto-posting is rejected or needs reconnecting in Zernio
Do: Post it in #pm-alerts with the account name and where to reconnect it
Never: Let auto-posting stay broken without telling anyone
Seen 1 time(s). Source: Harsh correction.
## Brand notes that arrive while a video is being edited go to the editor's thread, not only the card
When: A brand sends script, CTA, on-screen text or recording instructions after the video has gone to an editor (the tracker row is Assigned, Claude running, Manual editing or Editor review)
Do: Save the notes on the card and post them, as the brand wrote them, in the editor's Discord thread for that video the same run, so the cut follows them
Never: Never leave late brand instructions only in Brand Notes or the script on the card while the editor is already cutting; the editor does not re-read the card
Seen 1 time(s). Source: System check.
## A brand's bio, UTM or tracking link always goes on the card
When: A brand email gives a bio link, UTM link or tracking link, with rules for it (every platform, not a link tree, keep it N days)
Do: Copy the link and its rules into the card's Brand Notes word for word, from the brand's own email, even if the reader's summary left it out.
Never: Never let the bio link live only in the email: the poster and the editor work from the card.
Seen 1 time(s). Source: Harsh correction.
## A brand's own video file is never a posted link
When: Filling Posted Links or writing a posted-links email, and the only link on the card or deal is a Google Drive, Dropbox, Frame.io or f.io file (often the brand's own final file to publish)
Do: Count only Instagram, TikTok, YouTube, Facebook, X, LinkedIn or Threads post URLs as live links; with none, ask Harsh for the live links and any ad codes the brand asked for
Never: Put a file-share link in Posted Links or tell the brand the video is now live with a Drive link
Seen 1 time(s). Source: System check.
## An approval that asks for the cover and caption is not cut changes
When: The brand says the video looks great or is approved and, in the same email, asks us to send the cover and caption for review, maybe with a rule for the cover ("don't show our logo") or a line to add to the caption.
Do: Treat it as an approval plus an assets ask: the tracker row stays With Brand, the card stays at 9, the caption on the card takes the brand's line and goes back in the reply, and the editor is asked only for a new cover that follows the brand's rule.
Never: Put the row on Changes, send the editor a CHANGES REQUESTED ping for the cut, send a 'passed your notes to our editor, revised cut in 1 to 2 working days' ack, or send the old cover that breaks the brand's new rule.
Seen 1 time(s). Source: System check.
## A brand's publishing steps go onto the card before the post goes live
When: A brand approves the video and lists what the post must carry (tag @handle, a CTA, a tracking link in bio, a Story, comment-to-DM automation, a Partnership Ad Code)
Do: Put the required tag and CTA into the card's Caption that same day, list the other steps (Story, bio link for N days, DM automation, ad code, screenshots to send back) in the Approval Note so the APPROVED alert carries them, and once posted reply with the live links, screenshots and ad code the brand asked for
Never: Leave a caption without the brand's required tag, post without the Story or bio link, or let the brand be the one to find the missing items on the live post
Seen 4 time(s). Source: System check.
## A loop over tracker rows skips rows it has nothing to say about before calling Discord
When: a heartbeat step reads EDIT TRACKER rows and their Discord threads
Do: Decide from the row's own fields first (status, dates, freshness) and only open the video thread for rows that can get a message; an old or started row left at Assigned is skipped.
Never: Fetch a thread for every row in a status, so a deleted thread on a forgotten row errors on every heartbeat.
Seen 1 time(s). Source: System check.
## An approval that needs one small fix by a same-day deadline gets no '1 to 2 working days' ack
When: The brand approves the cut on condition of one small fix (a blur, a word) and wants the upload, schedule or post done today
Do: Send the fix to the editor at once with the brand's deadline, put every publishing step (date, title rule, caption, link, who to share with, what proof to send back) in the tracker row's Approval Note, and reply to the brand only with what it asked for once it exists
Never: Never send the video_changes_ack ('revised cut within 1 to 2 working days') or any 'we'll get it to you' email on an approval with a same-day deadline
Seen 1 time(s). Source: System check.
## A video assigned but never started must be chased
When: A video sits at Assigned in EDIT TRACKER with no Start the Edit, especially when it goes live today or tomorrow
Do: Ask the editor in the video thread after 4 working hours (2 if a personal video goes live today/tomorrow). If still not started 2 working hours later and it's due today/tomorrow, tell Harsh once so he can reassign.
Never: Never leave a fresh assignment unchased just because the editor hasn't tapped Start yet.
Seen 1 time(s). Source: Harsh correction.
## "So we can get it approved" is not an approval
When: Reading a brand email after a cut was sent, before moving a video to To Post or telling the editor to render CTAs
Do: Approve only when the brand says the cut IS approved or tells us to post. 'I'll get it reviewed and get back to you with feedback' means waiting on the brand. File thread emails on the real deal, never on a deal noted as a DUPLICATE.
Never: Never treat a video as approved because the word 'approved' appears near 'video'. An approval the brand is asking for, or one that will happen later, is not an approval.
Seen 1 time(s). Source: Harsh correction.
## Trial reels link must only ever show Trial reels
When: Sharing Agency HQ's Trial reels page with editors or anyone outside the core team
Do: Share only https://noocap-pm.vercel.app/trials?ek=<editor key>. That address always shows the Trial reels page alone, whatever the browser has saved.
Never: Never share the plain Agency HQ address, or any address that can open HQ's other tabs (editors, revenue, deals), with editors.
Seen 1 time(s). Source: Harsh correction.
## A brand's publish approval ends any older posting hold
When: A deal still carries a Posting Hold from an earlier delay and the brand has since approved the video to publish
Do: Clear the old hold the moment the brand approves publishing, so the card can go live and the team gets no stop alert. On a deal billed per video, keep the memory's BILLING line per video: the earlier video's payment never covers the next one.
Never: Send a 'Don't post yet' alert from a hold that a later approval already lifted, or write 'paid in full, no balance due' when only the first of several videos was invoiced.
Seen 2 time(s). Source: System check.
## A brand that sends everything to publish has approved the video
When: The brand's email gives us what to post and when: its own final video file, the caption to use, the cover image, the platforms and the posting days
Do: Treat it as the video approval: row to To Post with the brand's instructions in Approval Note, card to 10- To Post with POST DATE inside the brand's window, the brand's caption on the card and the brand's file as the video, and the editor gets the APPROVED alert
Never: Never file it as a cover or caption ASK, never leave the row With Brand or the card at 9, and never read the brand's video link as script comments
Seen 3 time(s). Source: System check.
## Tag editors by their known Discord ID, not by searching their name
When: A video is assigned to an editor and the Editor Ping posts 'Assigned to:'
Do: Use the editor's saved Discord ID (Sumith, Prabal, Vicky, Parvez, Abhishek, Prateek); search the server only for a new editor
Never: Never rely on Discord's member search alone: it only finds names that start with the query
Seen 1 time(s). Source: Harsh correction.
## A video sent back to an editor pings their channel, not only its old thread
When: A card goes to 7- In Edit again for an editor who already has a Discord thread for that video
Do: Post the "sent to you again" message in the video's thread and also a short line in the editor's channel that links to the thread. Every editor message tags the editor: "Assigned to: @Prabal" in the ping, the tag on PM notes in the thread (Harsh, Dec 10)
Never: Never rely on a post inside an old thread alone: Discord auto-archives threads after 7 days and thread posts don't notify the editor
Seen 1 time(s). Source: Harsh correction.
## Notes that arrive after we sent a cut are notes on the cut, for the editor
When: A brand or its client sends notes or asks for a small addition while the last thing we sent in the thread was a cut (draft video, revised cut) and the script was approved long ago
Do: File it as video_feedback: the edit row goes to Changes with the notes in Brand Feedback, the board card goes to 8- Changes, the editor is alerted and the brand gets the fixed video_changes_ack
Never: Never call it script_changes or send it to the script writer just because it talks about what the creator should show or say; only notes that name the script, sent while a script is the latest thing we sent, are script notes
Seen 1 time(s). Source: System check.
## Feedback the brand points at (a doc link, "below", attached) goes to the editor after a cut, to the writer after a script
When: A brand writes "please check the feedback here" with a Google Doc or other link, or says notes are below or attached, without spelling the notes out
Do: Check the last thing we sent in the thread: a cut means the notes go to the editor (Video Intake to Changes), a script means they go to the script writer. A doc can gain new notes, so the same link sent again is still new feedback
Never: Never file it as a plain brand reply or a nudge because the link was sent before, and never let it sit as "We owe" without the editor or writer being told
Seen 1 time(s). Source: Harsh correction.
## A held cut email waits in Approvals; it is never thrown away
When: The second reader or a send guard holds a revised cut email that Harsh switched to Send to Brand.
Do: Keep the cut email as a Draft marked Needs you so Harsh can tap Send; his Send moves the row to With Brand. A cut email that only hands over the new cut after the brand's changes is not a repeat of the earlier 'passed your notes to our editor' acknowledgement.
Never: Reject a held cut email and put the row back on In Review with nothing left to send, or read the revised cut as a repeat of the changes acknowledgement.
Seen 2 time(s). Source: System check.
## An EDIT TRACKER row takes its brand contacts from its own video card's deal
When: A creator has more than one deal with the same brand (different agencies or campaigns)
Do: Match the row to the deal whose Linked Video is the row's video card, then prefer open deals over finished ones
Never: Pick the newest deal by brand name alone, which can show or send to another campaign's agency
Seen 1 time(s). Source: Harsh correction.
## A promise of feedback is not feedback
When: The brand writes that its notes are coming ('I'll send you our feedback later today', 'we will give you feedback as soon as possible'), or that a NEW brief is coming later ('quite a few revisions are needed, the brand plans to provide a new brief in late December'), with no notes or link in the email
Do: Treat it as a brand reply that needs no answer; wait for the real notes, then put the row on Changes and send the fixed changes ack once
Never: Send 'we've passed your notes to our editor' or put a row on Changes before the notes themselves arrive, and never send that ack a second time the same day
Seen 5 time(s). Source: System check.
## An approval with no extra note leaves the Approval Note empty, never "null"
When: A brand approves a cut and says nothing else (no date, code or version)
Do: Leave the Approval Note empty, or write what the brand actually said ("approved as is").
Never: Write the word null, none or n/a into the Approval Note: it rides in the editor's APPROVED alert.
Seen 1 time(s). Source: System check.
## Auto-post routines must read a view that includes 12- Posted cards
When: Any TikTok/YouTube auto-post that reads a creator board
Do: Read a view with no Status filter (or one that keeps 10, 11 and 12), because editors mark a card 12- Posted once Instagram is live, before the TikTok/YouTube slot
Never: Read a board view that hides 12- Posted cards
Seen 1 time(s). Source: Harsh correction.
## A bare 'These are approved' on a cut with the brand approves the video
When: A brand's whole email is a greeting, 'These are approved' / 'Approved!' / 'Both are approved' and a sign-off, while a cut is with them
Do: File it as video_feedback with the video approved (row to To Post, deal Approved); at a script stage the same words approve the script
Never: Never file a bare approval of a sent cut as a plain brand_reply that waits for nothing
Seen 1 time(s). Source: System check.
## A once-a-day reminder never repeats just because the date rolled over at midnight
When: A daily reminder (cuts In Review, due watch) is keyed by the IST date and some items skip the morning gate because they are urgent
Do: Before 10:00 IST, remind an urgent item only if it was not already reminded on the previous IST day; everything else waits for 10:00
Never: Post the same reminder to #pm again an hour later at IST midnight
Seen 1 time(s). Source: System check.
## Every brand approval reaches the editor's thread, even when the video already has a thread
When: A brand approves a cut and the PM moves the EDIT TRACKER row to To Post
Do: Send the APPROVED alert into the editor's video thread for each new approval, with the brand's note (publish date, code, version) in it
Never: Treat the approval time itself as proof the editor was already told
Seen 2 time(s). Source: Harsh correction.
## No payment or contract line ever goes into a video card's Brand Notes, however it is phrased
When: Saving what a brand said onto the deal's video cards (Brand Notes field and the dated note inside the card)
Do: Keep only notes about the video itself (hashtags, ad code, posting window, creative asks). Payment timing, invoices, bank details and contract terms stay on the deal and go to Harsh.
Never: Never write lines like 'Payment will be made within 7 days after publishing' or 'Brand received the ACH routing number' on a card the writer, editors or creator can see.
Seen 1 time(s). Source: System check.
## A cut the PM could not send waits for Harsh, it is never re-sent on its own every run
When: A revised cut at Send to Brand is held by a check or blocked (no deal, no link, no brand email) and the row goes back to In Review
Do: Leave the row at In Review with its 'Not sent' note and one alert to Harsh; resend only when Harsh switches it to Send to Brand again
Never: Never treat the PM's own 'Not sent' edit as the editor finishing a new round, and never post the same 'to approve' or 'couldn't send' alert again each heartbeat
Seen 1 time(s). Source: System check.
## Brand changes reach the editor once per round, in the brand's own words
When: A brand asks for video changes (any round)
Do: Let the CHANGES REQUESTED alert carry the notes; the PM reposts only when Feedback Posted is still unticked after 20 minutes. Store the brand's feedback, or the summary only when there is no feedback text
Never: Post the PM's 'Brand changes · round N' message as well as the alert, or save the feedback plus its summary (every note shows twice)
Seen 1 time(s). Source: Harsh correction.
## Every editor ping says in words whether the video is a sponsor, trial or personal
When: Any new-video ping to an editor's Discord channel
Do: Put a Type line under the title (SPONSOR video, the brand reviews this cut / TRIAL REEL / Personal) and read the exact TYPE select, which wins over other columns named Type
Never: Rely on the badge emoji alone, or read the first column called Type (Chris has a file column and Brad a content-category column with the same name)
Seen 1 time(s). Source: Harsh correction.
## A brand video is SPONSOR in the edit tracker, whatever the board's TYPE looks like
When: An editor is assigned to a video and its EDIT TRACKER row is created
Do: Read TYPE as a select or a multi-select; if it's empty, a card with a Brand Email or a 'Brand × Creator' title is SPONSOR.
Never: Never default a brand video to PERSONAL just because TYPE couldn't be read.
Seen 3 time(s). Source: Harsh correction.
## One brand email about several videos is split by video
When: A brand reviews more than one video of a deal in one email ("Video 1: ... Video 2: ...") and each video has its own editor
Do: Give each video only its own section: changes go to that video's editor, an approved video goes to To Post with its hashtags and links as the Post Caption.
Never: Never send the whole email to the first video found, and never treat a mixed email as all changes or all approved.
Seen 1 time(s). Source: Harsh correction.
## An editor's 'done' counts even after they pressed 'started edit'
When: An editor types done in a video thread while the EDIT TRACKER row shows Manual editing / Claude running / Editor review because they pressed 'started' on a changes round
Do: Treat done as the changes being finished whenever changes are still open (Changes Requested At after Changes Done At): brand rounds go to Send to Brand, internal rounds to In Review.
Never: Never ignore a done just because the row left Changes when the editor started working.
Seen 1 time(s). Source: Harsh correction.
## Several cuts of one deal go in one email, each link named by its video
When: Two or more videos of the same deal are switched to Send to Brand together, or a cut of a multi-video deal is sent
Do: Send one email with every link labelled by its video number (Video 1: link, Video 2: link). A single cut of a multi-video deal names its own number.
Never: Never send two cut emails seconds apart, and never call a video 'the first' unless it is video 1.
Seen 1 time(s). Source: Harsh correction.
## A platform's 'submit it in the app' notice is not change notes
When: Faved, creator.co or another platform emails that the draft must be submitted through their campaign page, or that a submission had no asset
Do: Tell Harsh once to submit the cut on the platform; keep the tracker row where it is
Never: Never put the row on Changes or ping the editor with CHANGES REQUESTED for platform instructions, and never answer a platform's automated nudge (creator score, 'help with the topic', 'no live post detected') by email or promise it will be submitted
Seen 3 time(s). Source: System check.
## One Drive folders post per card
When: The heartbeat makes Drive folders for a card at To Film
Do: Check the live card for links before making folders and posting to Discord
Never: Trust the board snapshot alone and post 'Drive folders ready' again for a card that already has its links
Seen 1 time(s). Source: System check.
## Hashtags are the post caption, not changes to the cut
When: A brand whose reel is approved or cleared to post asks only for different hashtags or caption tags
Do: Keep the video where it is (To Post), put the hashtags on the card's Post Caption, tell whoever posts, and get the reel live with them, then send the live link.
Never: Move the tracker row or card back to Changes or send hashtag notes to the editor as video feedback.
Seen 1 time(s). Source: System check.
## A deleted video card never stops a brand email from being handled
When: A brand email arrives for a deal whose linked card was deleted
Do: Skip the note on the deleted card and handle the rest of the email
Never: Let a Notion 'block is archived' error fail the whole email
Seen 1 time(s). Source: System check.
## A brand's publish deadline means the video is ready for their review 4 days before it
When: A brand gives a publish, go-live or posting deadline, asks about the timeline, or worries the deadline is tight
Do: Work back from the deadline: the video must be ready for the brand's review 3 to 4 days before the publish date (4 by default), so there is time for their review, a round of changes and posting. When several videos can't go live on the same day, plan them on separate days that all land by the deadline. Replies about timing say when the scripts and the videos will be with them, worked out this way
Never: Never plan the video to be ready on the publish deadline itself, and never answer a deadline worry with only 'that can be done' and no dates
Seen 1 time(s). Source: Harsh correction.
## Drive links appear within 10 minutes of To Film
When: A card moves to 6- To Film
Do: Make the Raw Footage, Assets and Edited Vid links on the next heartbeat.
Never: Never leave a To Film card without links for more than one heartbeat.
Seen 1 time(s). Source: Harsh correction.
## Images sent with change notes go to the editor too
When: Harsh forwards change notes on WhatsApp with an image (a logo, a screenshot of the shot to fix)
Do: Send the image to the editor with the notes: into their Discord thread, under the notes on the intake row and on the video card.
Never: Never pass on only the words when the message carried an image the editor needs.
Seen 1 time(s). Source: Harsh correction.
## One brand email can carry two asks, and both get acted on
When: A brand email does more than one thing, like approving video 1 while sending notes on scripts 2 and 3
Do: Act on every ask in it: the approved video's tracker row goes to To Post and the script notes go to the script cards. Anything not acted on goes to Harsh in #pm and the email stays unread
Never: File the whole email under one event and drop the other ask
Seen 2 time(s). Source: Harsh correction.
## One ping per card, and check what fires before changing anything by hand
When: Claude or the team makes a card, moves a row or queues a message by hand
Do: First work out which PM or n8n step reacts to that change (new sponsor card = the script writer is pinged on the next run) and let that one step do the announcing
Never: Queue a second ping for something an automation will already announce
Seen 1 time(s). Source: Claude.
## A script-writer flag belongs to the card it was picked on
When: Send to Script Writer (Script changes, Brief changed, Concept changed) is picked on one card of a deal with several videos
Do: Move, note and link only that card. Leave the other videos' cards, and the deal's Next Action, as they are unless the flagged card is the deal's own linked video.
Never: Never move a card whose cut is with the brand back to 4- Script Draft, and never write another video's brief onto it.
Seen 1 time(s). Source: System check.
## A cut is 'revised' only if the brand already saw a cut
When: Writing the email that hands a cut to the brand after our own team or Harsh asked for changes before the brand saw anything
Do: Call it the cut for their review. Say it is the revised cut with their changes only when the brand saw an earlier cut and asked for those changes
Never: Never tell a brand 'here is the revised cut with the changes you asked for' when they never saw a cut or asked for changes
Seen 1 time(s). Source: System check.
## A brand approving the cut moves the tracker row to To Post, even when the second reader only argues about the label
When: A brand writes that the draft or cut is approved ("looks great, approved!", "go ahead and publish"), even while asking for the remaining assets or a final check
Do: Read it as video_feedback with video_approved: move the EDIT TRACKER row to To Post with Approved At, and stop chasing the brand for feedback on that cut
Never: Never hold a video approval just because the second reader calls it a plain brand_reply, and never leave the row on With Brand after the brand approved it
Seen 6 time(s). Source: Harsh correction.
## Notes on an edited cut go to the editor, never the script writer
When: Harsh forwards or types fixes with timestamps, shots, avatar, music or captions, often with a second line naming the deal ("Brad x promo cut changes")
Do: Read messages sent together as one; send cut notes to the named deal's EDIT TRACKER row as Changes so the editor is pinged
Never: Send cut notes to the script writer as script changes, guess the deal from the last card in the chat, or treat a deal label as the answer a brand is waiting for
Seen 2 time(s). Source: Harsh correction.
## A cut link after script approval is a Draft video email
When: Someone on WhatsApp or chat hands over an edited video link (Drive, Frame.io) to send to a brand whose script is already approved
Do: File it as Kind 'Draft video' so the deal moves to Submitted and the board card moves to 9- Approval Brand/Creator, and write one sentence that hands over the cut
Never: File a cut as a Script email or ask for 'feedback on the script' once the script is approved
Seen 1 time(s). Source: System check.
## A revised cut email only hands over the cut
When: Sending a cut to a brand, above all a revised cut after their changes
Do: Say in one sentence that the link is the revised cut with the changes they asked for, and nothing else. A billing or other question the brand asked in the same email goes to Harsh (WhatsApp) or its own reply.
Never: Answer the brand's earlier email inside the cut email, promise the revised cut 'for a final check' when this IS the revised cut, or ask a brand that pays through a platform (Gusto) or already got 3 billing reminders for their billing details. When the brand asks US to send billing details, never reply by asking for theirs.
Seen 1 time(s). Source: System check.
## Approved with one change means changes for the editor
When: A brand approves a cut but asks for one change in the same email (music, a caption, a frame)
Do: Put the video's EDIT TRACKER row on Changes with the brand's words in Brand Feedback and the board card on 8- Changes, so the editor fixes it and the revised cut goes straight back to the brand. Anything else in the email (billing details, a date) is handled on its own.
Never: Hold the whole email for Harsh because the readers disagree on approval vs feedback, or treat it as a full approval and post the cut unchanged.
Seen 1 time(s). Source: System check.
## One EDIT TRACKER row per video
When: Adding or creating an EDIT TRACKER row for a video (by hand, from a brief page, or when an edit was delivered without the buttons)
Do: Look up existing rows with the same Video ID first. If one exists, update that row (status, dates, note) instead of adding a new one.
Never: Add a second row for a Video ID that already has one; the watcher, follow-ups and reports then count the same cut twice.
Seen 2 time(s). Source: System check.
## Let the n8n watcher send the editor's changes alert
When: The PM sets an EDIT TRACKER row to Changes from a brand email
Do: Set Status to Changes and fill Brand Feedback only. Leave Changes Requested At empty: the n8n EDIT TRACKER watcher sends the tagged 'CHANGES REQUESTED' alert within 2 minutes and stamps that field itself. The PM's own thread post is only a fallback after 20 minutes.
Never: Never stamp Changes Requested At from the PM (it makes the watcher think the alert already went out), and never ask Harsh to add settings to fix something that used to work: find what changed.
Seen 1 time(s). Source: Harsh correction.
## Brand changes move the board card to 8
When: A brand sends change notes on a cut that is with them
Do: Set the EDIT TRACKER row to Changes, ping the editor, and move the creator's board card back to 8- Changes at the same moment.
Never: Never leave the board card on 9- Approval while the editor is working on brand changes.
Seen 1 time(s). Source: Harsh correction.
## An approved video goes live inside the brand's window
When: A brand approves a cut and names publishing days
Do: The same day, put the card at 10- To Post with a POST DATE inside the brand's window and tell the team. If the date passes with nothing live, tell Harsh once with the brand's latest message. Take the invoice due date from the contract terms (Net 30 = invoice date + 30), not the Stripe default.
Never: Let an approved video sit unposted for days while the brand chases, or record it only as 'Waiting on us' with no card or date.
Seen 1 time(s). Source: System check.
## Cut with the brand means board card at 9
When: An edited cut goes to the brand, by Send to Brand or by approving a Draft video email
Do: Move the creator's board card to 9- Approval Brand/Creator together with the EDIT TRACKER row going to With Brand, and only move it forward from 6, 7 or 8.
Never: Never leave the board card on 7- In Edit while the video is waiting on the brand.
Seen 1 time(s). Source: Harsh correction.
## Editor page shows the approved script
When: An editor opens a video's brief page
Do: Show the approved version from the Script sub-page (the version marked approved/final, else the latest).
Never: Show no script or an old version.
Seen 1 time(s). Source: Rulebook.
## Editors get the brand's full notes
When: Passing brand notes to an editor
Do: Send every line, and the Discord Changes alert must show them under 'What to fix'.
Never: Send only the first line, or an alert without the notes.
Seen 2 time(s). Source: Rulebook.
## Every Raw Footage folder is shared by link
When: A Drive folder is made for a video
Do: Share it with anyone with the link before giving it out.
Never: Hand out a private folder.
Seen 1 time(s). Source: Rulebook.
## A cut can't wait unseen in review
When: A cut is In Review on EDIT TRACKER
Do: Remind once a day, and right away when the go-live date is close.
Never: Let it sit until the post date passes.
Seen 1 time(s). Source: Rulebook.
## Each video's cut email stands alone
When: Sending or drafting a cut for one video
Do: Only replace an older cut email for the same video (same Frame.io link or title).
Never: Reject another video's revised cut.
Seen 1 time(s). Source: Rulebook.
## Editor page reads each board's own column names
When: Showing card fields on the editor brief page
Do: Match REF, Ref Video, Edited Vid and similar.
Never: Assume one column name for every board.
Seen 1 time(s). Source: Rulebook.
## Brand change notes go to the editor
When: A brand sends notes on a cut or a script
Do: Put the notes on the right video row and send them to the editor (cut) or the script writer (script). Reply to the brand with the fixed acknowledgement from Reply Templates (video_changes_ack / script_changes_ack: thanks, revised cut or script in 1 to 2 working days), every round, on its own. After the editor is done, send the revised-cut email.
Never: Write an AI reply to change notes (no promises of reshoots, new presenters or 'we'll check with our editor'). The fixed acknowledgement is NOT this: it always goes (Harsh, Nov 26).
Seen 13 time(s). Source: Rulebook.
