import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { mkdtempSync, rmSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import { fileURLToPath } from "node:url";
import { DatabaseSync } from "node:sqlite";
import { createTestStudio } from "@studio/testing";
import { initStudioStore, openStudioStore } from "@studio/adapters";
import { ConflictError, NotFoundError, StoreError } from "@studio/core";

// P0 persistence (see PLAN.md). Offline: one temp SQLite file per test, the text provider is a fixed fake, and the
// fresh process is a second vitest run of tests/p0-persistence-reopen.test.ts.
const WEEK = "2027-01-04";
const DRAFT_EN = "Synthetic persisted draft line.";
const REVIEW_EN = "Synthetic persisted reviewed line, warmer.";
const sha = (b: Buffer | string) => createHash("sha256").update(b).digest("hex");
const reasonOf = (fn: () => unknown): string => {
  try { fn(); return "no error"; } catch (e) { return e instanceof StoreError ? e.reason : `other: ${String(e)}`; }
};
const dir = mkdtempSync(join(tmpdir(), "studio-p0-"));
const repoRoot = fileURLToPath(new URL("..", import.meta.url));

afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

describe("init, open, and refusals leave the file untouched", () => {
  it("init creates one file and refuses an existing path without changing it", () => {
    const path = join(dir, "init.db");
    initStudioStore(path);
    expect(existsSync(path)).toBe(true);
    const before = sha(readFileSync(path));
    expect(reasonOf(() => initStudioStore(path))).toBe("exists");
    expect(sha(readFileSync(path))).toBe(before);
  });

  it("open refuses a missing store and does not create it", () => {
    const path = join(dir, "missing.db");
    expect(reasonOf(() => openStudioStore(path))).toBe("missing");
    expect(existsSync(path)).toBe(false);
  });

  it("open refuses a malformed file and leaves its bytes unchanged", () => {
    const path = join(dir, "malformed.db");
    writeFileSync(path, "this is not a sqlite database\n");
    const before = sha(readFileSync(path));
    expect(reasonOf(() => openStudioStore(path))).toBe("corrupt");
    expect(sha(readFileSync(path))).toBe(before);
  });

  it("open refuses an incompatible schema version and leaves the file unchanged", () => {
    const path = join(dir, "future.db");
    initStudioStore(path);
    const db = new DatabaseSync(path);
    db.prepare("UPDATE meta SET value = ? WHERE key = 'schema_version'").run("99");
    db.close();
    const before = sha(readFileSync(path));
    expect(reasonOf(() => openStudioStore(path))).toBe("incompatible");
    expect(sha(readFileSync(path))).toBe(before);
  });
});

describe("Lodge (synthetic) state survives a fresh process, and Friends stays separate", () => {
  const path = join(dir, "lodge.db");
  const out = join(dir, "reopen.json");
  const parent: Record<string, unknown> = {};

  beforeAll(async () => {
    initStudioStore(path);
    const store = openStudioStore(path);
    const ctx = createTestStudio({ store });
    const drafter = ctx.studio.team.registerAgent(ctx.dorgham, { name: "synthetic-drafter", adapterId: "fake-text", accountableMemberId: ctx.dorgham });
    ctx.studio.team.grant(ctx.dorgham, drafter, "content.draft", "lodge");
    const lodge = ctx.studio.session(ctx.dorgham).forClient("lodge");
    lodge.research.decide("R-01", "accepted");
    ctx.fakeText.nextOutput({ proposals: [{ pieceId: "LDG-03", fields: { caption_en: DRAFT_EN } }] });
    const [draft] = await lodge.content.draftWeek({ weekStart: WEEK });
    ctx.fakeText.nextOutput({ proposals: [{ pieceId: "LDG-03", fields: { caption_en: REVIEW_EN } }] });
    const set = await lodge.content.applyComments([{ pieceId: "LDG-03", field: "caption_en", instruction: "warmer" }]);
    const reviewed = lodge.content.acceptProposal(set.proposals[0]!.id);
    const approval = lodge.approvals.approve("LDG-03", reviewed.id);
    const decision = lodge.clientDecisions.record({ approvalId: approval.id, channel: "whatsapp", outcome: "approved", note: "Synthetic client OK", evidence: "synthetic-ref-001" });
    const pack = lodge.exports.build(WEEK);
    parent.draftId = draft!.id;
    parent.reviewedId = reviewed.id;
    parent.approvalId = approval.id;
    parent.decisionId = decision.id;
    parent.packHash = pack.manifest.packHash;
    parent.manifestSha = sha(pack.files["manifest.json"]!);
    parent.revisionIds = pack.manifest.revisions.map((r) => r.revisionId);
    store.close();
  });

  it("a fresh process opens the same file and reports the same IDs, packHash and manifest hash", () => {
    execFileSync(process.execPath, [join(repoRoot, "node_modules", "vitest", "vitest.mjs"), "run", "tests/p0-persistence-reopen.test.ts"], {
      cwd: repoRoot, env: { ...process.env, STUDIO_REOPEN_DB: path, STUDIO_REOPEN_OUT: out }, stdio: "pipe",
    });
    const child = JSON.parse(readFileSync(out, "utf8"));
    expect(child.pid).not.toBe(process.pid);
    expect(child.reviewedId).toBe(parent.reviewedId);
    expect(child.approvalId).toBe(parent.approvalId);
    expect(child.decisionId).toBe(parent.decisionId);
    expect(child.packHash).toBe(parent.packHash);
    expect(child.manifestSha).toBe(parent.manifestSha);
    expect(child.revisionIds).toEqual(parent.revisionIds);
  });

  it("the reopened process issues a new ID that does not collide with any earlier ID", () => {
    const child = JSON.parse(readFileSync(out, "utf8"));
    const issued = new Set([parent.draftId, parent.reviewedId, parent.approvalId, parent.decisionId, ...(parent.revisionIds as string[])]);
    expect(issued.has(child.newFindingId)).toBe(false);
    expect(child.newFindingNumber).toBeGreaterThan(Number(String(parent.decisionId).split("-")[1]));
  });

  it("a Friends Bar actor in a fresh process still sees its own data and cannot reach the approved Lodge content", () => {
    const child = JSON.parse(readFileSync(out, "utf8"));
    expect(child.friendsPieces).toBe(11);
    expect(child.friendsLodgeRead).toBe("NotFoundError");
    expect(child.friendsPackHasLodge).toBe(false);
  });
});

describe("a failed commit rolls back and writes nothing", () => {
  it("approve fails when the commit fails, the piece is unchanged, and a later retry succeeds", async () => {
    const path = join(dir, "rollback.db");
    initStudioStore(path);
    const real = openStudioStore(path);
    let failNext = false;
    const flaky = { ...real, commit: (x: Parameters<typeof real.commit>[0]) => { if (failNext) throw new Error("injected storage failure"); return real.commit(x); } };
    const ctx = createTestStudio({ store: flaky });
    const lodge = ctx.studio.session(ctx.dorgham).forClient("lodge");
    const before = lodge.getPiece("LDG-03");
    failNext = true;
    expect(() => lodge.approvals.approve("LDG-03", before.latestRevisionId)).toThrow("injected storage failure");
    expect(lodge.getPiece("LDG-03").status).toBe(before.status);
    expect(lodge.approvals.get("LDG-03")).toBeNull();
    failNext = false;
    expect(lodge.approvals.approve("LDG-03", before.latestRevisionId).revisionId).toBe(before.latestRevisionId);
    real.close();
    const reopenedStore = openStudioStore(path);
    const reopened = createTestStudio({ store: reopenedStore }).studio.session("dorgham").forClient("lodge");
    expect(reopened.approvals.get("LDG-03")?.revisionId).toBe(before.latestRevisionId);
    reopenedStore.close();
  });
});

describe("clean run without a store is unchanged", () => {
  it("createTestStudio with no store still works in memory", () => {
    const ctx = createTestStudio();
    expect(ctx.studio.session(ctx.dorgham).forClient("lodge").listPieces()).toHaveLength(11);
  });
});
