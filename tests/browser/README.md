# Pilot browser check (A9 local, synthetic only)

Entry point: `pnpm pilot:browser` (from the repo root). Optional: `-- --out <new-dir>` to choose the output folder.
Self-test (must fail): `pnpm pilot:browser -- --selftest-fail`.

What it runs: builds the repo into the output folder, creates a fresh synthetic store there, starts the pilot as separate
loopback-only processes on ephemeral ports, and drives the installed Chrome over loopback DevTools with a scratch profile.
Set `STUDIO_CHROME` if Chrome is not at the standard Windows path. This script downloads nothing and calls no provider; the pilot and its requests use loopback only. Chrome runs with background networking turned off, but Chrome's own network behaviour is not sandboxed, so this check does not promise that Chrome contacts no external host.

Covered (synthetic Lodge week 2027-01-04):
- Owner, desktop 1440x900 and handset 390x844: Tab order across all enabled controls (DOM order) with focus rings;
  keyboard Enter and Space activate accept/hold/reject, draft, save, review, approve and record; text entry through input events.
- Owner review before approval: approve is disabled until the owner reviews the exact revision, then enabled.
- Client decision recorded locally ("nothing sent"); export contains only the approved current revision.
- Restart in a different process: the export hash must match the hash taken before the restart.
- Friends human (separate process): Friends-only client list, no Lodge text, Lodge request and export not found, and the draft control disabled. Server refusal of Friends writes is tested in `tests/a9-pilot.test.ts`, not by this browser check.
- RTL/LTR: Arabic caption `dir=rtl lang=ar`, English `dir=ltr lang=en`, at desktop and handset.

Not covered (do not treat as A9/A30 done): the export preview frame is not a Tab stop in headless Chrome and is excluded;
no colour-scheme or Arabic visual-snapshot checks; no screen reader; no real device, real timing or spreadsheet baseline;
no PDF export. Output (screenshots, `report.json`, Chrome profile, build) stays in the chosen output folder.
