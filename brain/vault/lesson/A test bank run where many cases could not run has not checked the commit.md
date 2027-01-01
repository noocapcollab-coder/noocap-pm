---
type: lesson
---
When: The test bank gate runs after a new commit or lesson and some cases error out (timeout, model or quota failure)
Do: Count a run as partial when errored cases reach 10% of the bank (at least 3), so the gate runs again and starts with the cases that errored
Never: Never log a gate run as a complete check of a commit or lesson when a large share of its cases never ran
Seen 1 time(s). Source: System check.

## Links
- [[PM lessons  Other]]
