---
type: lesson
---
When: Adding or changing a heartbeat step that loops over pages, deals or model calls
Do: Pass the heartbeat's late() into the step and stop before the next item once it is true, so the next tick picks up the rest; record the step's real duration
Never: Check the clock only once before a loop of model calls or Notion writes and let it run into the 250 s hard stop
Seen 1 time(s). Source: System check.

## Links
- [[PM lessons  Other]]
