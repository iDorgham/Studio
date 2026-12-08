import { describe, it, expect } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { createTestStudio } from "@studio/testing";
import { initStudioStore, openStudioStore } from "@studio/adapters";
import { initPilotStore } from "../pilot/a9/app";
import { cookieOf, startPilot } from "./pilot-session";

// Synthetic store file in a fresh temp directory, removed afterwards. No real client data.
const WEEK = "2027-01-04";
const NOTE = "Synthetic: tighten the greeting line.";
const repoRoot = fileURLToPath(new URL("..", import.meta.url));

async function call(base: string, method: string, path: string, body?: unknown): Promise<{ status: number; json: any }> {
  const res = await fetch(base + path, {
    method,
    headers: { cookie: cookieOf(base), ...(body === undefined ? {} : { origin: base, "content-type": "application/json" }) },
    body: body === undefined ? undefined : JSON.stringify(body),
  });
  return { status: res.status, json: await res.json() };
}

describe("internal review request: persistence and compatibility (synthetic store)", () => {
  it("the note survives closing and reopening the store, and never reaches the export", () => {
    const dir = mkdtempSync(join(tmpdir(), "studio-rr-"));
    const file = join(dir, "studio.db");
    try {
      initStudioStore(file);
      const store1 = openStudioStore(file);
      const first = createTestStudio({ store: store1 });
      const s1 = first.studio.session(first.dorgham).forClient("lodge");
      const r0 = s1.getPiece("LDG-03").latestRevisionId;
      s1.review.submit("LDG-03", r0);
      s1.review.requestChanges("LDG-03", r0, NOTE);
      store1.close();

      const store2 = openStudioStore(file);
      const second = createTestStudio({ store: store2 });
      const s2 = second.studio.session(second.dorgham).forClient("lodge");
      expect(s2.getPiece("LDG-03").status).toBe("draft");
      expect(s2.getPiece("LDG-03").reviewRequest).toEqual({ revisionId: r0, note: NOTE, requestedBy: second.dorgham, requestedAt: expect.any(String) });
      expect(JSON.stringify(s2.exports.build(WEEK))).not.toContain(NOTE);
      store2.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a review record read back after reopening is a detached, read-only snapshot of the stored record", () => {
    const dir = mkdtempSync(join(tmpdir(), "studio-rr-"));
    const file = join(dir, "studio.db");
    try {
      initStudioStore(file);
      const store1 = openStudioStore(file);
      const first = createTestStudio({ store: store1 });
      const s1 = first.studio.session(first.dorgham).forClient("lodge");
      const r0 = s1.getPiece("LDG-03").latestRevisionId;
      s1.review.submit("LDG-03", r0);
      s1.review.requestChanges("LDG-03", r0, NOTE);
      store1.close();

      const store2 = openStudioStore(file);
      try {
        const second = createTestStudio({ store: store2 });
        const s2 = second.studio.session(second.dorgham).forClient("lodge");
        const view = s2.getPiece("LDG-03").reviewRequest!;
        expect(Object.isFrozen(view)).toBe(true);
        expect(() => {
          (view as { note: string }).note = "changed by a caller";
        }).toThrow(TypeError);
        expect(s2.getPiece("LDG-03").reviewRequest?.note).toBe(NOTE);
        expect(s2.listPieces().find((p) => p.id === "LDG-03")?.reviewRequest).not.toBe(view);
      } finally {
        store2.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });

  it("a piece record written without the field loads with no review request, and the record is not rewritten to add one", () => {
    const dir = mkdtempSync(join(tmpdir(), "studio-rr-"));
    const file = join(dir, "studio.db");
    try {
      initStudioStore(file);
      const store1 = openStudioStore(file);
      createTestStudio({ store: store1 });
      store1.close();

      const store2 = openStudioStore(file);
      const ctx = createTestStudio({ store: store2 });
      const s = ctx.studio.session(ctx.dorgham).forClient("lodge");
      expect(s.getPiece("LDG-03").reviewRequest).toBeUndefined();
      const stored = store2.loadClient("lodge").pieces.find((p) => p.id === "LDG-03")!;
      expect("reviewRequest" in stored).toBe(false);
      store2.close();
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});

// Local HTTP route check over the pilot server, on its own synthetic store. Structural only: no browser.
describe("internal request-changes over the local pilot API", () => {
  it("submit, request changes, the note is shown internally only, and the export never carries it", async () => {
    const dir = mkdtempSync(join(tmpdir(), "studio-rr-http-"));
    const file = join(dir, "pilot.db");
    try {
      initPilotStore(file, repoRoot);
      const srv = await startPilot({ dbPath: file, repoRoot, persona: "owner", port: 0 });
      try {
        const piece = async () => (await call(srv.url, "GET", `/api/week?client=lodge&week=${WEEK}`)).json.pieces.find((p: any) => p.id === "LDG-03");
        const rid = (await piece()).revision.id;
        const sub = await call(srv.url, "POST", "/api/submit", { client: "lodge", pieceId: "LDG-03", revisionId: rid });
        expect(sub.status).toBe(200);
        const req = await call(srv.url, "POST", "/api/review/request-changes", { client: "lodge", pieceId: "LDG-03", revisionId: rid, note: NOTE });
        expect(req.status).toBe(200);
        expect(req.json.status).toBe("draft");
        expect((await piece()).reviewRequest).toEqual(expect.objectContaining({ revisionId: rid, note: NOTE }));
        expect((await piece()).revision.id).toBe(rid); // no new revision from requesting changes
        const blank = await call(srv.url, "POST", "/api/review/request-changes", { client: "lodge", pieceId: "LDG-03", revisionId: rid, note: "  " });
        expect(blank.status).not.toBe(200);
        const exp = await call(srv.url, "GET", `/api/export?client=lodge&week=${WEEK}`);
        expect(exp.status).toBe(200);
        expect(JSON.stringify(exp.json)).not.toContain(NOTE);
      } finally {
        await srv.close();
      }
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  });
});
