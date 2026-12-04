# Studio PRD v1.1 audit: gaps and what to change

Scope read: PRD v1.1 (English) and the v1.1 Research and Gap-Closure Addendum (English). Not read: v1.0, the Arabic files. Nothing was modified.

## Verdict
The PRD is strong on governance (approvals, isolation, idempotency, evidence states) and weak on the product itself. It specifies how to stay safe far more than it specifies why Dorgham would open this every day. As written, P0 proves the safety machinery with fake content and delivers an export, which is a worse experience than the spreadsheet it replaces. The fixes below are ordered by how much they change whether this becomes a real product.

## A. Pain-point and product gaps (highest impact)

1. **P0 removes the two hard parts of the pain.** Research is operator-entered (the public-source adapter is not in P0) and drafting uses deterministic fixture adapters. So P0 never tests the thing that saves time: research gathered for you and copy drafted for you. The A9 time comparison against the spreadsheet will measure typing into forms, and it will lose.
   *Fix:* make P0 include one real text adapter on sanitized data, and one approved public-source fetch (event notices, competitor pages) with operator-citation fallback. Keep every safety gate as written.
2. **The loop never closes until P2.** Export-only for P0 and P1, real scheduling in P2 behind two more gates. Meta Business Suite already schedules for free. Without a publish handoff the studio is a pre-production notebook.
   *Fix:* define the export pack format now (what file, what columns, what Meta Business Suite or Instagram can ingest) so "approved export" is one step from scheduled. Verify the current Meta bulk-upload options before committing; I did not check.
3. **Client approval is missing.** "No client portal" is fine, but clients like these usually approve over WhatsApp. The PRD has Dorgham approving, white-label PDFs, and nothing between them.
   *Fix:* add a "sent to client / client decision recorded" state with attached evidence (screenshot or note). That is where rework rounds actually come from.
4. **Arabic is a checkbox, not a quality bar.** A32 tests RTL and parity. Nothing says which Arabic (Egyptian dialect vs MSA, per client, per channel), who reviews it, or how mixed Arabic/English hospitality copy and hashtags are handled. LLM Arabic quality is the biggest real risk in the product.
   *Fix:* per-client language voice in Brand DNA, an Arabic review state, and 5 to 10 gold examples per client used as fixtures.
5. **No problem validation.** The baseline measurement is good but happens after the build. You have a live monthly process today.
   *Fix:* record the baseline on the next real week now (active minutes, waiting time, rework rounds). It costs nothing and sets what P0 must beat.
6. **Internal tool or product is unresolved.** Multi-tenant scoping, white-label exports and a Role Library point at a product. "Internal implementation baseline", two named clients and P3 "synthetic identities" say internal tool. These need different architectures (tenant model, billing, onboarding).
   *Fix:* decide in the PRD. My recommendation: build for two clients, but keep client scope server-side and tenant-shaped so productizing is a migration, not a rewrite.
7. **Positioning and defensibility are absent.** No competitor comparison (Meta Business Suite, Buffer/Later, ChatGPT with a spreadsheet). The defensible angle is probably evidence-gated research plus bilingual hospitality voice plus per-client isolation. Say it, and cut what does not serve it.

## B. Scope problems

8. **Scope far exceeds a solo operator's need.** 32 acceptance items, 9 work packages, a 64-title Role Library, capacity forecasting and hierarchy drag-and-drop (P3), plus a finance ledger and FX handling. Team, Role Library, forecasting and the ledger are separate products. They should leave the PRD and return as a roadmap note, because each one adds permissions and data-model weight now.
9. **Two PRD copies per version.** EN and AR files are 78 KB and 124 KB. Two sources of truth will drift.
   *Fix:* one canonical English spec; Arabic is a derived translation, regenerated, never edited independently.
10. **Decision Inbox is the stated Home but is not in the P0 path.** The product promise (one morning screen) is deferred while its supporting machinery is not.

## C. Internal contradictions to resolve before any build

11. The addendum is still headed "Draft addendum to PRD v1.0" and its P0 includes a missing-asset blocker, per-channel preview, a SIMULATED receipt and a repeat for the second client. v1.1 explicitly removes all of those from P0. Mark the addendum superseded or fold it in.
12. A12 is tagged P0 but tests edits to Friends drafts, while P0 produces no Friends content.
13. Evidence-state and decision vocabulary differ between the addendum and v1.1 (verified/operator-provided/conflicting/stale/unverified vs the addendum's variants); pick one enum.
14. P0 persistence: the addendum allows a disposable runtime with a documented reset, v1.1 A9 requires "reopen to verify persistence". Choose.
15. Section 14 says "Dody reviews, reports to Dorgham" but Dody's authority vs Dorgham's is never defined (can Dody approve content?).

## D. Specification gaps an implementer will hit

16. **Undefined terms:** "week" (Mon to Sun? Cairo time?), "ready for review", what exactly is in the "export pack" (format, fields, filename, versioning).
17. **No concrete data model**, only entity names. A schema sketch for Client, Week, ResearchFinding, InsightDecision, ContentPiece, ContentRevision, Approval, Export is enough for P0.
18. **Stack and runtime undecided** (Postgres vs local DB; Codex CLI vs Claude Code as the text provider; "runtime unavailable when desktop sleeps" listed as a risk with no answer).
   *Fix:* pick a P0 stack in the PRD. Recommendation: typed web app, Postgres (or SQLite for P0 behind a repository interface), client scope enforced in a single server-side data-access layer, plus a test that fails if any query lacks a client filter.
19. **No non-functional targets** (draft latency, export size, accessibility level other than "keyboard and focus", backup or reset).
20. **Unresolvable references.** Every source link is a ChatGPT anchor. The January workbook, the role workbook and the visual mockup are not in the folder, yet section 14 lists them as handoff inputs.
21. **Success targets are all deferred** ("set only after reviewing the baseline"), so nothing can fail the pilot. Pre-commit a threshold (for example, median active minutes to ready-for-review at least 30% lower than baseline) and revise it only with the baseline in hand.

## E. Recommended restructure

- **P0 (smaller, more real):** client scope + isolation, research brief (one real public fetch + operator citation fallback), real text adapter on sanitized data, one Lodge week bilingual draft, scoped comments, immutable approval, client-decision record, export pack in a defined format. Cut A30's worker-restart recovery from P0 (it is P1 behaviour already).
- **P1:** month view, Decision Inbox as Home, Calendar/Timeline, simulated receipt, handoff to real scheduling.
- **Later / separate:** finance ledger, Team and Role Library, forecasting, generation, connected analytics.
- **Spec hygiene before build:** resolve items 11 to 15, add items 16 to 19, record the baseline, decide internal-vs-product.

## Decisions needed from Dorgham
1. Internal tool for two clients, or productizable (affects tenant model)?
2. Allow one real LLM text adapter and one public-source fetch in P0?
3. Where do clients actually approve today (WhatsApp, email, in person)?
4. Which Arabic register per client?
5. Move finance and Team out of the PRD into a roadmap appendix?
