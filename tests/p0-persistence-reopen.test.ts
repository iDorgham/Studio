import { describe, it, expect } from "vitest";
import { writeFileSync } from "node:fs";
import { createTestStudio } from "@studio/testing";
import { openStudioStore } from "@studio/adapters";
import { NotFoundError } from "@studio/core";

// Run only by tests/p0-persistence.test.ts, in a separate Node process. Skipped in the normal suite.
const DB = process.env.STUDIO_REOPEN_DB;
const OUT = process.env.STUDIO_REOPEN_OUT;
const WEEK = "2027-01-04";

describe.skipIf(!DB || !OUT)("fresh process reopen of the Lodge store", () => {
  it("opens the same file, reports IDs and export hashes, and checks Friends access", async () => {
    const { createHash } = await import("node:crypto");
    const store = openStudioStore(DB!);
    const ctx = createTestStudio({ store });
    const lodge = ctx.studio.session(ctx.dorgham).forClient("lodge");
    const approval = lodge.approvals.get("LDG-03")!;
    const pack = lodge.exports.build(WEEK);
    const decision = pack.manifest.revisions[0]!.clientDecisionId!;
    const finding = lodge.research.addFinding({
      category: "market_trends", finding: "Synthetic reopen probe", evidenceState: "operator-provided", confidence: "low",
      source: { title: "synthetic", publisher: "synthetic", locator: "synthetic-locator" }, accessed: "2027-01-04", caveat: "synthetic", suggestedAction: "none",
    });
    const friends = ctx.studio.session(ctx.dorgham).forClient("friends");
    const friendsPack = JSON.stringify(friends.exports.build(WEEK));
    let friendsLodgeRead = "readable";
    try { friends.getPiece("LDG-03"); } catch (e) { friendsLodgeRead = e instanceof NotFoundError ? "NotFoundError" : String(e); }
    writeFileSync(OUT!, JSON.stringify({
      pid: process.pid,
      reviewedId: pack.manifest.revisions[0]!.revisionId,
      approvalId: approval.id,
      decisionId: decision,
      packHash: pack.manifest.packHash,
      manifestSha: createHash("sha256").update(pack.files["manifest.json"]!).digest("hex"),
      revisionIds: pack.manifest.revisions.map((r) => r.revisionId),
      newFindingId: finding.id,
      newFindingNumber: Number(finding.id.split("-")[1]),
      friendsPieces: friends.listPieces().length,
      friendsLodgeRead,
      friendsPackHasLodge: /LDG-|lodge/i.test(friendsPack),
    }, null, 2));
    store.close();
    expect(decision).toBeTruthy();
  });
});
