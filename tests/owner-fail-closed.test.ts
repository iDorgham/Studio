import { describe, it, expect, afterAll } from "vitest";
import { mkdtempSync, rmSync, readFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { createHash } from "node:crypto";
import { DatabaseSync } from "node:sqlite";
import { createTestStudio } from "@studio/testing";
import * as adapters from "@studio/adapters";
import { initStudioStore, openStudioStore } from "@studio/adapters";
import { ForbiddenError, NotFoundError } from "@studio/core";

// Owner authority for stores that have no owner marker (written before owner markers existed).
// Synthetic fixture only. Every legacy-shaped store here is a temporary copy created by this test; no real store is used,
// and no runtime code path restores owner authority. A store without an owner marker must fail closed and stay unchanged.
const dir = mkdtempSync(join(tmpdir(), "studio-owner-fail-closed-"));
afterAll(() => { rmSync(dir, { recursive: true, force: true }); });

const OWNER = "dorgham";
const STAFF = "friends-staff";
const WEEK = "2027-01-04";
const sha = (path: string) => createHash("sha256").update(readFileSync(path)).digest("hex");

// Builds a legacy-shaped store in a temporary file: the owner runs normal operations while marked, then the owner markers
// are removed with raw SQL in that temporary copy. Old code never wrote owner rows, so this matches the old layout.
function legacyShapedCopy(name: string): { path: string; approvalId: string; decisionId: string } {
  const path = join(dir, name);
  initStudioStore(path);
  const store = openStudioStore(path);
  const ctx = createTestStudio({ store, members: [{ id: STAFF, name: "Friends staff (synthetic)" }] });
  const agent = ctx.studio.team.registerAgent(OWNER, { name: "synthetic-drafter", adapterId: "fake-text", accountableMemberId: OWNER });
  ctx.studio.team.grant(OWNER, agent, "content.draft", "lodge");
  ctx.studio.team.grant(OWNER, STAFF, "research.read", "friends");
  ctx.studio.team.grant(OWNER, STAFF, "content.draft", "friends");
  // LDG-07 has no Arabic text, so this approval needs no Arabic review.
  const owner = ctx.studio.session(OWNER).forClient("lodge");
  const approval = owner.approvals.approve("LDG-07", owner.getPiece("LDG-07").latestRevisionId);
  const decision = owner.clientDecisions.record({ approvalId: approval.id, channel: "whatsapp", outcome: "approved", note: "Synthetic legacy OK" });
  store.close();
  const raw = new DatabaseSync(path);
  raw.exec("DELETE FROM meta WHERE key LIKE 'owner:%'");
  raw.close();
  return { path, approvalId: approval.id, decisionId: decision.id };
}

describe("a store without an owner marker fails closed for owner authority", () => {
  it("the owner has no owner access, and no owner-only action is allowed", () => {
    const { path } = legacyShapedCopy("fail-closed.db");
    const store = openStudioStore(path);
    try {
      const ctx = createTestStudio({ store });
      expect(() => ctx.studio.session(OWNER).forClient("lodge")).toThrow(NotFoundError);
      expect(() => ctx.studio.team.grant(OWNER, STAFF, "research.read", "lodge")).toThrow(ForbiddenError);
      expect(() => ctx.studio.team.pause(OWNER, STAFF)).toThrow(ForbiddenError);
    } finally {
      store.close();
    }
  });

  it("opening and reading the store writes nothing: the file bytes are unchanged and the historical records are intact", () => {
    const { path, approvalId, decisionId } = legacyShapedCopy("read-only.db");
    const before = sha(path);
    const store = openStudioStore(path);
    const lodgeBefore = store.loadClient("lodge");
    const orgBefore = store.loadOrg();
    const ctx = createTestStudio({ store });
    expect(() => ctx.studio.session(STAFF).forClient("lodge")).toThrow(NotFoundError);
    expect(ctx.studio.session(STAFF).forClient("friends").listPieces().length).toBe(11);
    store.close();

    expect(sha(path)).toBe(before);
    const reopened = openStudioStore(path);
    try {
      const lodgeAfter = reopened.loadClient("lodge");
      expect(lodgeAfter).toEqual(lodgeBefore);
      expect(reopened.loadOrg()).toEqual(orgBefore);
      expect(lodgeAfter.approvals.map((a) => a.id)).toContain(approvalId);
      expect(lodgeAfter.decisions.map((d) => d.id)).toContain(decisionId);
      expect(reopened.loadOrg().owners ?? []).toEqual([]);
    } finally {
      reopened.close();
    }
    expect(sha(path)).toBe(before);
  });

  it("the adapter exposes no runtime API that restores owner authority", () => {
    // Exact runtime export list, compared sorted (the export order is not part of the contract). A new export must be added here on purpose.
    expect(Object.keys(adapters).sort()).toEqual([
      "ROBOTS_PRODUCT_TOKEN", "USER_AGENT", "buildClaudeInvocation", "buildFetcher", "buildProviders", "createClaudeProvider",
      "createNodeTransport", "createPublicFetcher", "initStudioStore", "nodeSpawn", "openStudioStore", "parseClaudeJson",
      "runClaude", "validateClaudeConfig", "validateProposal",
    ]);
  });
});

describe("the current owner flow and the staff boundary still hold on a marked store", () => {
  it("a marked store keeps owner review, approval, export, restart and Friends isolation", () => {
    const path = join(dir, "marked.db");
    initStudioStore(path);
    let store = openStudioStore(path);
    let ctx = createTestStudio({ store, members: [{ id: STAFF, name: "Friends staff (synthetic)" }] });
    ctx.studio.team.grant(OWNER, STAFF, "research.read", "friends");
    ctx.studio.team.grant(OWNER, STAFF, "content.draft", "friends");
    const owner = ctx.studio.session(OWNER).forClient("lodge");
    const rev = owner.saveRevision("LDG-03", {
      baseRevisionId: owner.getPiece("LDG-03").latestRevisionId,
      fields: { caption_en: "Synthetic reviewed line.", caption_ar: "(تجريبي) سطر مراجعة." },
    });
    expect(() => owner.approvals.approve("LDG-03", rev.id)).toThrow(); // review first
    owner.arabic.markReviewed(rev.id);
    const approval = owner.approvals.approve("LDG-03", rev.id);
    const exportBefore = JSON.stringify(owner.exports.build(WEEK).manifest);
    store.close();

    store = openStudioStore(path);
    ctx = createTestStudio({ store });
    try {
      const reopened = ctx.studio.session(OWNER).forClient("lodge");
      expect(reopened.approvals.get("LDG-03")?.id).toBe(approval.id);
      expect(JSON.stringify(reopened.exports.build(WEEK).manifest)).toBe(exportBefore);
      expect(() => ctx.studio.session(STAFF).forClient("lodge")).toThrow(NotFoundError);
      expect(ctx.studio.session(STAFF).allClients().listPieces().every((r) => r.clientId === "friends")).toBe(true);
      expect(() => ctx.studio.team.grant(STAFF, STAFF, "research.read", "lodge")).toThrow(ForbiddenError);
    } finally {
      store.close();
    }
  });
});
