---
type: lesson
---
When: A test bank writer case is run for a kind (Invoice, Posted links, Payment chase, Follow-up...) whose production path has its own gate before the draft is written
Do: Mirror the production gate in heartbeatSkip (lib/testbank.js) so the case is skipped exactly when production would not draft, e.g. a final invoice while a platform the deliverables name has no live link (draftsToEmail/platformChecks)
Never: Never report a case as broken by a commit or a lesson when production would not have written that draft, because a false regression switches a good lesson off or tells the system check to undo a good commit
Seen 1 time(s). Source: System check.

## Links
- [[PM lessons  Other]]
