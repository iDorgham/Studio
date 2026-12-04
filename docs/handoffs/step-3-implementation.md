# Step 3 handoff: implement P0 until the tests go green

For: the coding agent working in T3 Code on `D:\Work\AI\Projects\Studio`.
Written: 2026-12-04, after Step 2 merged. This note records claims, not authority. Check them against the repo and `AGENTS.md` before acting.

## 1. Goal and done criteria

Implement the P0 behaviour that `tests/` specifies, so that the red suite turns green without weakening any test.

Done when all of these hold, with the output shown as evidence:
1. `pnpm test` (vitest): 8 files, 77 tests, **77 passed, 0 failed, 0 skipped**.
2. `pnpm typecheck` (`tsc --noEmit -p tsconfig.json`): 0 errors.
3. No test file, assertion, fixture or threshold was loosened. If a test seems wrong, stop and ask (section 6).
4. Work is committed on a feature branch (not `main`) and not pushed. Dorgham approves each push and merge separately.

Out of scope for Step 3: the web UI and `e2e/` (stays `test.fixme`, Playwright not installed), the real Claude CLI call (only the adapter against the injected fake `spawn`), Postgres, deployment and publishing.

## 2. Current state (verified 2026-12-04)

- Repo: `D:\Work\AI\Projects\Studio`, remote `origin` = github.com/iDorgham/Studio.
- `main` = `4278fae` (merge of PR #1, Step 2), local and origin in sync. Working tree clean apart from this file.
- Toolchain: Node v26.13.1, pnpm 10.18.0, vitest 5.1.2, typescript 7.0.2, @types/node 26.6.11. Dependencies are already installed.
- Red baseline at `62b603f` (same tree as `main`): 77/77 failing. 66 fail with `NOT_IMPLEMENTED`. 11 in `tests/claude-adapter-contract.test.ts` fail because they expect `ValidationError` or `ProviderOutputError` (or `reason: "schema_violation"` / `"output_cap_exceeded"`), and the stub throws a plain `Error`. `tsc` is clean.
- Path aliases `@studio/core`, `@studio/adapters` and `@studio/testing` point at `packages/*/src/index.ts` in both `vitest.config.ts` and `tsconfig.json`. TypeScript 7 rejects `baseUrl`, and `paths` must start with `./`. Keep it that way.

## 3. Read first (do not copy, reference)

1. `AGENTS.md`: the hard rules. They override this note.
2. `docs/specs/p0-spec.md`, section 2 "Rules the tests fix", and section 3 (acceptance map).
3. `packages/core/src/contracts.ts` and `errors.ts`: the domain types and error classes. Implement against them.
4. `packages/testing/src/index.ts`: `createTestStudio()` is the seam every test uses (seeding, fake clock, fake text provider, fake fetch transport).
5. `tests/*.test.ts`: the executable spec.
6. `docs/specs/spike-claude-no-tools.md`: Claude CLI evidence (flags, JSON envelope, error conditions).
7. `docs/specs/claude-adapter-contract.md`: the written adapter contract. See section 5: it disagrees with the tests in places.
8. `fixtures/lodge`, `fixtures/friends`: synthetic data, 11 pieces each. Never present it as real.

Never edit `docs/Project/` (owner-controlled).

## 4. Decisions already made, with reasons

- **Stack is fixed.** TypeScript, pnpm workspace, SQLite via `node:sqlite` behind a repository interface, Postgres later. "T3" means the T3 Code app, not the T3 Stack. Do not add Next.js, tRPC or Prisma.
- **Tests are the spec.** `p0-spec.md` says so: change a rule in the spec and in the test together, and only with Dorgham's approval.
- **Scope is resolved server-side.** An out-of-scope ID and a missing ID raise the same `NotFoundError` message, so nothing reveals that another client exists.
- **Approvals are immutable.** An edit makes a new revision. Only humans approve, set `arabicReviewed`, grant capabilities, or record client decisions.
- **Evidence state is never upgraded by an operator decision.**
- **The Claude JSON envelope is confirmed** by the spike (`type`, `subtype`, `is_error`, `num_turns`, `permission_denials`, `result`, …). This closes the first open item in `p0-spec.md` section 4.
- **Dependencies:** zod may be added for validation if needed (named in p0-spec section 4). Any other new dependency needs approval.

## 5. Known conflicts: stop and ask, do not pick silently

The written contract (`docs/specs/claude-adapter-contract.md`) and the drop's tests were authored separately. Where they differ, the **tests** currently decide what passes. Do not edit either file to reconcile them. List the differences for Dorgham:
- Error class for a bad config: doc says `ConfigError`, tests expect `ValidationError`. There is no `ConfigError` in `errors.ts`.
- Config field names: doc uses `executable`, tests and `packages/adapters` use `exePath`.
- Test location: doc names `packages/adapters/test/claude-cli.contract.test.ts`, the real file is `tests/claude-adapter-contract.test.ts`.
- The doc's port (`TextProvider.draft` / `DraftRequest` / `DraftProposal`) is richer than the adapter functions the tests call (`buildClaudeInvocation`, `validateClaudeConfig`, `parseClaudeJson`, `runClaude`, `validateProposal`).
- The spike lists extra error conditions the tests don't check (`permission_denials` non-empty, `num_turns > 1`). Implementing them is safe only if no test breaks.

Implement to the tests. Report this list in your final message so Dorgham can rule on the doc.

## 6. Stop and return a decision when

(From `AGENTS.md`.) A test looks wrong or contradicts the spec; a cross-client leak path; an unsafe retry or approval path; unclear data provenance; a need for a new dependency or for work outside section 1; anything that would publish, push, merge, delete, spend money, send a client message or connect an account.

## 7. Next safe action

1. `git switch -c step-3-p0-impl` from `main` (`4278fae`).
2. Run `pnpm test` and `pnpm typecheck` once. Confirm the baseline in section 2 before changing anything.
3. Go test file by test file, smallest first. Suggested order: `a3-revisions-export`, `a1-isolation`, `a12-scoped-edits`, `a27-approval`, `a31-research`, `a32-a36-language-team-client`, `a35-public-fetch`, `claude-adapter-contract`. Show the failing test, then the passing test, for each.
4. Commit in small steps on the branch. Do not push.

## 8. Authority

- Granted: create a local branch, edit `packages/`, add files under `packages/`, commit locally on the feature branch.
- Not granted (ask Dorgham each time): push, merge, PR, editing `tests/` or specs, new dependencies other than zod, editing `docs/Project/`, any external effect.

## 9. Report back with

The `pnpm test` and `pnpm typecheck` output; the branch and commit list; any test you believe is wrong, with its reason (unchanged); the section 5 differences; anything left red and why.
