import { describe, it, expect } from "vitest";
import { writeFileSync } from "node:fs";
import { fileURLToPath } from "node:url";
import { cookieOf, startPilot } from "./pilot-session";

// Child process for tests/a9-pilot.test.ts. Runs only when A9_PILOT_REOPEN=1, so the normal suite skips it.
// Opens the SAME store file in a new process (owner persona, read-only GETs) and writes what it serves.
const enabled = process.env.A9_PILOT_REOPEN === "1";

describe.skipIf(!enabled)("A9 pilot reopened in a fresh process", () => {
  it("serves the same approved export from the same file", async () => {
    const repoRoot = fileURLToPath(new URL("..", import.meta.url));
    const dbPath = process.env.A9_PILOT_DB!;
    const out = process.env.A9_PILOT_OUT!;
    const server = await startPilot({ dbPath, repoRoot, persona: "owner", port: 0 });
    try {
      const headers = { cookie: cookieOf(server.url) };
      const res = await fetch(`${server.url}/api/export?client=lodge&week=2027-01-04`, { headers });
      const body = await res.json();
      const week = await (await fetch(`${server.url}/api/week?client=lodge&week=2027-01-04`, { headers })).json();
      const approvedIds = body.manifest.revisions.map((r: { revisionId: string }) => r.revisionId);
      writeFileSync(out, JSON.stringify({
        pid: process.pid,
        packHash: body.hashes.packHash,
        manifestSha: body.hashes.manifestJson,
        indexSha: body.hashes.indexHtml,
        revisionIds: approvedIds,
        decisionId: body.manifest.revisions[0]?.clientDecisionId ?? null,
        pieceStatuses: week.pieces.map((p: { id: string; status: string }) => [p.id, p.status]),
      }));
      expect(res.status).toBe(200);
    } finally {
      await server.close();
    }
  });
});
