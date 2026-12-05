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

  it.each([
    ["missing-table", "a v1 table is missing", (db: DatabaseSync) => db.exec("DROP TABLE grants")],
    ["bad-seeded", "the seeded flag is not 0 or 1", (db: DatabaseSync) => db.prepare("UPDATE meta SET value = '2' WHERE key = 'seeded'").run()],
    ["bad-counter", "the counter is not a number", (db: DatabaseSync) => db.prepare("UPDATE meta SET value = 'abc' WHERE key = 'counter'").run()],
  ])("open refuses a damaged store (%s) and leaves the file unchanged", (name, _label, damage) => {
    const path = join(dir, `damaged-${name}.db`);
    initStudioStore(path);
    const db = new DatabaseSync(path);
    damage(db);
    db.close();
    const before = sha(readFileSync(path));
    expect(reasonOf(() => openStudioStore(path))).toBe("corrupt");
    expect(sha(readFileSync(path))).toBe(before);
  });

  it("init refuses to overwrite an existing file even when it is not a store", () => {
    const path = join(dir, "not-a-store.db");
    writeFileSync(path, "keep me\n");
    const before = sha(readFileSync(path));
    expect(reasonOf(() => initStudioStore(path))).toBe("exists");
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
    lodge.arabic.markReviewed(reviewed.id); // Arabic text present: human review of this exact revision first (A32)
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

describe("a failed commit rolls back inside SQLite and writes nothing", () => {
  it("a failure after writes begin leaves the file and memory unchanged; after reopening, a retry succeeds", () => {
    const path = join(dir, "rollback.db");
    initStudioStore(path);
    const store = openStudioStore(path);
    const ctx = createTestStudio({ store });
    const lodge = ctx.studio.session(ctx.dorgham).forClient("lodge");
    const before = lodge.getPiece("LDG-03");

    // Review first (a committed, persisted human review), so the approval reaches the SQLite insert and the injected failure.
    lodge.arabic.markReviewed(before.latestRevisionId);
    // Make the real commit fail in SQLite, after its DELETEs and earlier INSERTs have run in the transaction.
    const sabotage = new DatabaseSync(path);
    sabotage.exec("CREATE TRIGGER fail_approvals BEFORE INSERT ON approvals BEGIN SELECT RAISE(ABORT, 'injected storage failure'); END");
    sabotage.close();

    expect(() => lodge.approvals.approve("LDG-03", before.latestRevisionId)).toThrow(/injected storage failure/);
    expect(lodge.getPiece("LDG-03")).toEqual(before);
    expect(lodge.approvals.get("LDG-03")).toBeNull();
    store.close();

    // Reopen before retrying: the file must show the state from before the failed call.
    const reopenedStore = openStudioStore(path);
    const reopenedCtx = createTestStudio({ store: reopenedStore });
    const reopened = reopenedCtx.studio.session(reopenedCtx.dorgham).forClient("lodge");
    expect(reopened.getPiece("LDG-03")).toEqual(before);
    expect(reopened.approvals.get("LDG-03")).toBeNull();

    const unblock = new DatabaseSync(path);
    unblock.exec("DROP TRIGGER fail_approvals");
    unblock.close();
    expect(reopened.approvals.approve("LDG-03", before.latestRevisionId).revisionId).toBe(before.latestRevisionId);
    reopenedStore.close();

    const finalStore = openStudioStore(path);
    const finalCtx = createTestStudio({ store: finalStore });
    expect(finalCtx.studio.session(finalCtx.dorgham).forClient("lodge").approvals.get("LDG-03")?.revisionId).toBe(before.latestRevisionId);
    finalStore.close();
  });
});

describe("clean run without a store is unchanged", () => {
  it("createTestStudio with no store still works in memory", () => {
    const ctx = createTestStudio();
    expect(ctx.studio.session(ctx.dorgham).forClient("lodge").listPieces()).toHaveLength(11);
  });
});
