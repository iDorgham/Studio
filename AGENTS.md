# AGENTS.md: rules for any coding agent working in this repo

Source of truth: PRD v1.1 sections 1-4, 6-7, 12-15, plus the v1.2 changes recorded in PLAN.md. If they conflict, stop and return the question.

## Must not change
- Client scope is resolved server-side from identity and membership. Never trust a client ID, role or actor from UI text. Out-of-scope IDs must not reveal that the other client exists.
- Approved revisions are immutable. Any edit creates a new revision and invalidates approval for that revision only.
- Evidence states (verified / operator-provided / conflicting / stale / unverified-unavailable) are never upgraded by operator approval.
- Hierarchy and reporting lines are display data, never permissions.
- Agents cannot approve their own output, set `Arabic reviewed`, or grant themselves capabilities.
- No publishing, paid requests, client messages, account connections, deployment, push, merge or deletion without separate exact approval from Dorgham.
- Fixtures are synthetic. Do not present invented venue facts, dishes or events as real.

## Process
- Spec first, then tests (red -> green -> refactor). Show failing-then-passing evidence.
- One implementer at a time on overlapping files. Do not edit `docs/Project/` (owner-controlled) or other worktrees.
- Secrets never go in app data, fixtures, logs or git. Provider credentials are referenced by name and stored outside the repo.
- Report failures outside your scope; do not skip or weaken tests.

## Stop and return a decision when
No approved baseline, a spec conflict, unsafe retry/approval path, cross-client leakage, unclear data provenance, or a need to exceed scope.
