---
type: lesson
---
When: Any new code path that sends a brand email by itself (auto-send of invoices, cuts, scripts, chases)
Do: Send through autoSend (lib/outbox.js), which holds a draft whose Why starts with Needs you and runs autoHoldReason; keep approveAndSend for Harsh's own Send tap
Never: Call approveAndSend from a heartbeat or any automatic step, because it sends whatever the draft's flags say
Seen 1 time(s). Source: System check.

## Links
- [[PM lessons  Payments]]
