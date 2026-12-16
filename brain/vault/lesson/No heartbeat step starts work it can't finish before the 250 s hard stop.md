---
type: lesson
---
When: A heartbeat step (Invoices, billing asks, pay links, wiki) is reached late in a tick
Do: Check the clock between units of work, stop starting new units past the hard-late point (215 s) and leave the rest for the next tick; set report.now before each step so a hard stop names it
Never: Never let a step run 'overtime' with no ceiling, and never leave a step unnamed so a Partial run says 'after Deal emails' with no clue
Seen 1 time(s). Source: System check.

## Links
- [[PM lessons  Other]]
