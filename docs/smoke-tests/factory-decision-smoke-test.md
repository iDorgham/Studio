# TEMPORARY factory decision smoke test

> **Do not merge.** This is a disposable, docs-only pull request that exists only to
> exercise the `factory-decision` check on a pull request in report-only mode (SF-001).
> It changes no product behaviour, policy, permissions or settings.

- Mode under test: `report-only` (from `.factory/policy.yaml` on `main`, unchanged here)
- Expected check: `factory/decision` with conclusion `neutral`
- Owner action: none required. Close the PR without merging once the check result is recorded.
