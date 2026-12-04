# Studio PRD v1.2: proposed change list (draft for Dorgham's edits)

Based on the v1.1 audit and Dorgham's answers of 2026-12-04. Nothing has been applied to the PRD files.

## Decisions taken (from Dorgham)
- **Internal tool.** The Lodge and Friends Bar are the first test, not the market.
- **P0 may include one real text adapter and one public fetch** (Claude to design the safe version; see 3 and 4).
- **Clients approve by WhatsApp, email or call.**
- **Arabic register: Egyptian** for both clients.
- **Team is the core.** Adding a content agent activates the Content section. Adding a generative-AI agent activates media generation.

## 1. Team becomes the core: capability-gated modules (replaces "Team is P3")
Challenge first: v1.1 treats Team as P3 (hierarchy drag-and-drop, 64-title Role Library, capacity forecasting). Dorgham's intent is different and better: Team is the **registry that decides which modules exist**. Keep that, and keep the P3 extras out.

**P0 slice of Team (small):**
- `Member` = human or agent. Every agent has a named accountable human (Dorgham) and a status (active / paused).
- `Capability` = a string such as `research.read`, `content.draft`, `media.generate`. Each member holds capabilities **scoped per client**.
- **A module is visible and usable only if at least one active member holds its capability for that client.** Content section needs `content.draft`. Media generation needs `media.generate`. Research needs `research.read`. With no agent registered, the section shows an empty state ("Add a content agent to enable drafting") and manual editing still works.
- P0 ships with: Dorgham (human, all approval capabilities), one text agent (`content.draft`, `research.read`). A media agent exists as a registered but **off** slot, so the activation rule is tested without enabling generation.
- Capability checks happen server-side, per client, on every command. UI visibility is derived from the same data, never the other way round.

**Rules to keep (already in v1.1 section 12):** hierarchy/reporting lines are display and routing only, never permissions; an agent returns work to an accountable human; an agent cannot approve its own output; revoked membership stops a running job.

**Stays P3:** drag-and-drop hierarchy, Role Library, trials, capacity forecasting, managers and contributors.

**Risk to watch:** capability-as-feature-flag turns into a permissions matrix. Cap it at three capabilities in P0 and one rule: module on/off = "exists an active holder".

## 2. Client approval step (new)
New states on a content revision after Editorial Approval: `Sent to client` and `Client decision` (approved / changes requested / no response).
- Record: channel (WhatsApp / email / call), date/time, who, a short note, optional screenshot or pasted message as evidence.
- Recorded by the operator. No WhatsApp or email API in P0.
- A client "changes requested" reopens only the named fields (reuses scoped comments).
- Export pack includes a client-ready file (PDF and plain-text/WhatsApp-pasteable version) with the exact approved revision ID.

## 3. Real text adapter in P0 (exception to "no secrets / provider")
- Provider-independent interface already in v1.1 (section 6). First implementation: a locally signed-in CLI on Dorgham's machine (the PRD already proposes this), so no API key is stored in the app. Which CLI (Claude Code or Codex) is Dorgham's call; the interface must not care.
- Inputs: only the selected client's accepted insights, brand voice and sanitized fixtures. No real client data, no credentials, no spend beyond an existing subscription.
- Output is an untrusted proposal: schema-validated, targets only the requested fields, human accepts every change.
- Fallback: deterministic fixture adapter stays for tests and offline use.
- Needs Dorgham's explicit approval as an exception to v1.1's "no provider dependency in P0".

## 4. One public fetch in P0 (exception to "no live API traffic")
- Allowlist of domains per client (official event/venue notices, named competitor public pages). GET only, no login, no paywall bypass, honour robots.txt, rate limit, cache the snapshot.
- Store: URL, fetch time, content hash, excerpt, publication date if present. Evidence state starts `unverified` until the operator verifies; operator approval never upgrades it (as in v1.1).
- Fallback: operator-entered citation, labelled operator-provided.
- Add a test that a non-allowlisted domain and any login-requiring page are refused.

## 5. Egyptian Arabic quality bar (replaces "RTL checkbox")
- Per-client voice record: register = Egyptian dialect, formality level, words to use/avoid, emoji and hashtag rules, how English brand/menu terms are written (Arabic script or Latin).
- 5 to 10 gold Egyptian-Arabic examples per client (supplied by Dorgham) used as fixtures and as the review reference.
- Add an `Arabic reviewed` state set by a human; an agent cannot set it.
- Keep v1.1 A32 (RTL, mixed script, date and export parity) and add: an MSA-drift check on a sample (the reviewer flags non-Egyptian phrasing; no automatic scoring claim).
- Open question: is Arabizi (Latin-script Arabic) ever wanted for captions?

## 6. Clean-up of contradictions (from audit items 11 to 15)
- Mark the addendum "superseded by v1.1" (or fold it in); remove blocker, per-channel preview, SIMULATED receipt and second-client repeat from P0 everywhere.
- Re-tag A12 to use Lodge drafts, with the Friends check kept as a separate read-only isolation test.
- One evidence-state enum: verified / operator-provided / conflicting / stale / unverified-unavailable.
- Persistence: P0 must persist across restart (A9 wins); drop the "disposable runtime" allowance.
- Define Dody's authority (review and acceptance only, or can approve content?).
- Define "week" (Monday to Sunday, Africa/Cairo), "ready for review", and the export pack (format, fields, filename, version).

## 7. Revised P0 acceptance set
Keep: A1, A3 (P0 part), A9, A12 (re-tagged), A27 (P0 part), A31, A32. Trim A30 to keyboard, focus and RTL only (worker-restart recovery moves to P1).
Add:
- **A33 Capability gating:** with no `content.draft` holder, Content drafting is unavailable and manual edit works; adding the text agent enables it for that client only; pausing it disables it immediately; the media slot stays off.
- **A34 Client decision:** record a WhatsApp approval with evidence; a change request reopens only the named fields; the approved export shows the exact revision.
- **A35 Public fetch safety:** allowlisted GET works; off-list and login pages refused; snapshot stored with hash and date.
- **A36 Egyptian voice:** draft from gold examples; reviewer marks `Arabic reviewed`; an agent cannot set it.

## 8. Recorded baseline (do before build)
Time the next real weekly cycle for one client: active minutes to ready-for-review, waiting time, rework rounds, follow-up questions. Pre-commit a target after seeing it (suggested starting point: median active minutes at least 30% below baseline).

## 9. Still unresolved
- Which text CLI/provider (Claude Code, Codex, other)? Needs Dorgham's approval for the P0 exception.
- Which public domains per client for the fetch allowlist?
- Where will the repo live (dedicated Studio repo, location, remote or local only)? Nothing is created until approved.
- The January workbook and gold Arabic examples are not in the Studio folder.
