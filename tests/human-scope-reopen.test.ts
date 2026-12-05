import { describe, it, expect, afterAll } from "vitest";
import { mkdtempSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createTestStudio } from "@studio/testing";
import { initStudioStore, openStudioStore } from "@studio/adapters";
import { ForbiddenError, NotFoundError } from "@studio/core";

// Scope and Arabic review must survive a SQLite reopen in a new store handle. Synthetic fixtures only.
const dir = mkdtempSync(join(tmpdir(), "studio-scope-reopen-"));
afterAll(() => { rmSync(dir, { recursive: true, force: true }); });
const STAFF = "friends-staff";

describe("a store without owner markers fails closed", () => {
  it("a store written before the owner role existed gives no member owner access (nothing is labelled owner by default)", () => {
    const path = join(dir, "no-owner.db");
    initStudioStore(path);
    const store = openStudioStore(path);
    createTestStudio({ store }).studio; // seed the store
    store.close();
    const raw = new DatabaseSync(path);
    raw.exec("DELETE FROM meta WHERE key LIKE 'owner:%'");
    raw.close();

    const reopened = openStudioStore(path);
    try {
      const ctx = createTestStudio({ store: reopened });
      expect(() => ctx.studio.session(ctx.dorgham).forClient("lodge")).toThrow(NotFoundError);
      expect(() => ctx.studio.team.grant(ctx.dorgham, ctx.dorgham, "research.read", "lodge")).toThrow(ForbiddenError);
    } finally {
      reopened.close();
    }
  });
});

describe("human scope and Arabic review survive a SQLite reopen", () => {
  it("the owner role, the staff Friends-only membership and the exact Arabic review persist", () => {
    const path = join(dir, "scope.db");
    initStudioStore(path);

    let store = openStudioStore(path);
    let ctx = createTestStudio({ store, members: [{ id: STAFF, name: "Friends staff (synthetic)" }] });
    ctx.studio.team.grant(ctx.dorgham, STAFF, "research.read", "friends");
    ctx.studio.team.grant(ctx.dorgham, STAFF, "content.draft", "friends");
    const owner = ctx.studio.session(ctx.dorgham).forClient("lodge");
    const rev = owner.saveRevision("LDG-03", {
      baseRevisionId: owner.getPiece("LDG-03").latestRevisionId,
      fields: { caption_en: "Synthetic reviewed line.", caption_ar: "(تجريبي) سطر مراجعة." },
    });
    owner.arabic.markReviewed(rev.id);
    owner.approvals.approve("LDG-03", rev.id);
    store.close();

    store = openStudioStore(path);
    ctx = createTestStudio({ store });
    try {
      expect(() => ctx.studio.session(STAFF).forClient("lodge")).toThrow(NotFoundError);
      expect(ctx.studio.session(STAFF).forClient("friends").listPieces()).toHaveLength(11);
      expect(() => ctx.studio.team.grant(STAFF, STAFF, "research.read", "lodge")).toThrow(ForbiddenError);

      const reopenedOwner = ctx.studio.session(ctx.dorgham).forClient("lodge");
      expect(reopenedOwner.approvals.get("LDG-03")?.revisionId).toBe(rev.id);
      expect(reopenedOwner.getRevision(rev.id).arabicReviewed).toBe(true);
      expect(() => ctx.studio.team.grant(ctx.dorgham, STAFF, "research.read", "lodge")).not.toThrow();
    } finally {
      store.close();
    }
  });
});
