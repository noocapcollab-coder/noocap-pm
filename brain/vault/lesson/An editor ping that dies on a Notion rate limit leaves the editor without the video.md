---
type: lesson
---
When: The n8n editor ping (NOOCAP Pipeline Editor Ping Version 2) runs while Notion is rate limiting the workspace
Do: Every Notion node in the editor ping retries 5 times 5 s apart. After any failed run, check whether the Discord ping went out and whether the EDIT TRACKER row exists, and repair the missing half only (a row with the thread already opened, or a fresh ping when nothing went out).
Never: Never re-fire the whole ping for a video whose Discord thread already opened: that posts the editor a second NEW VIDEO message.
Seen 1 time(s). Source: System check.

## Links
- [[PM lessons  Video & editors]]
