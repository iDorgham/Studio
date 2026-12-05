import { describe, it, expect } from "vitest";
import { createTestStudio } from "@studio/testing";
import { ConflictError, hashFields } from "@studio/core";

const WEEK = "2027-01-04";
describe("A3 revisions, approval immutability, export (P0)", () => {
  it("editing an approved revision creates a new revision and leaves the approval snapshot intact", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const piece = s.getPiece("LDG-03");
    const r1 = s.getRevision(piece.latestRevisionId);
    s.arabic.markReviewed(r1.id); // Arabic text present: a human reviews this exact revision first (A32)
    const approval = s.approvals.approve("LDG-03", r1.id);
    expect(approval.contentHash).toBe(r1.contentHash);

    const r2 = s.saveRevision("LDG-03", { baseRevisionId: r1.id, fields: { caption_en: "Wishing you a joyful Christmas. The Lodge." } });
    expect(r2.id).not.toBe(r1.id);
    expect(r2.number).toBe(r1.number + 1);
    expect(s.getRevision(r1.id).fields.caption_en).toBe(r1.fields.caption_en); // snapshot unchanged
    expect(s.approvals.get("LDG-03")?.revisionId).toBe(r1.id); // old approval still points at r1
    expect(s.getPiece("LDG-03").status).toBe("draft"); // a save never submits: the edited piece is draft until explicitly submitted
    expect(s.getPiece("LDG-02").status).toBe("blocked"); // others untouched
  });

  it("revisions are frozen: mutating a returned object does not change stored state", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const r = s.getRevision(s.getPiece("LDG-03").latestRevisionId);
    try { (r.fields as { caption_en: string }).caption_en = "tampered"; } catch { /* frozen objects may throw */ }
    expect(s.getRevision(r.id).fields.caption_en).not.toBe("tampered");
  });

  it("repeating an unchanged save is a no-op", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const r1 = s.getRevision(s.getPiece("LDG-03").latestRevisionId);
    const again = s.saveRevision("LDG-03", { baseRevisionId: r1.id, fields: { caption_en: r1.fields.caption_en } });
    expect(again.id).toBe(r1.id);
  });

  it("a save against a stale base revision is a conflict, never a silent overwrite", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const r1 = s.getRevision(s.getPiece("LDG-03").latestRevisionId);
    s.saveRevision("LDG-03", { baseRevisionId: r1.id, fields: { caption_en: "second" } });
    expect(() => s.saveRevision("LDG-03", { baseRevisionId: r1.id, fields: { caption_en: "third" } })).toThrow(ConflictError);
  });

  it("export contains exactly the approved English and Arabic fields, status and source references", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const r = s.getRevision(s.getPiece("LDG-03").latestRevisionId);
    s.arabic.markReviewed(r.id);
    s.approvals.approve("LDG-03", r.id);
    const pack = s.exports.build(WEEK);
    const row = pack.manifest.revisions.find((x) => x.pieceId === "LDG-03")!;
    expect(row.status).toBe("approved");
    expect(row.fields.caption_en).toBe(r.fields.caption_en);
    expect(row.fields.caption_ar).toBe(r.fields.caption_ar);
    expect(row.contentHash).toBe(hashFields(r.fields as Record<string, unknown>));
    expect(Array.isArray(row.evidence)).toBe(true);
  });

  it("unapproved and blocked pieces are skipped with a reason, not exported", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const r0 = s.getPiece("LDG-03").latestRevisionId;
    s.arabic.markReviewed(r0);
    s.approvals.approve("LDG-03", r0);
    const pack = s.exports.build(WEEK);
    expect(pack.manifest.revisions.map((x) => x.pieceId)).toEqual(["LDG-03"]);
    expect(pack.manifest.skipped).toEqual(expect.arrayContaining([
      { pieceId: "LDG-02", reason: "blocked" },
      { pieceId: "LDG-04", reason: "blocked" },
    ]));
  });

  it("the export is deterministic for identical inputs", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const r0 = s.getPiece("LDG-03").latestRevisionId;
    s.arabic.markReviewed(r0);
    s.approvals.approve("LDG-03", r0);
    expect(s.exports.build(WEEK).manifest.packHash).toBe(s.exports.build(WEEK).manifest.packHash);
  });
});

describe("A3 export never ships a stale approval", () => {
  it("a piece edited after approval is skipped as not_approved until the new revision is approved", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const r1 = s.getPiece("LDG-03").latestRevisionId;
    s.arabic.markReviewed(r1);
    s.approvals.approve("LDG-03", r1);
    s.saveRevision("LDG-03", { baseRevisionId: r1, fields: { caption_en: "changed after approval" } });
    const pack = s.exports.build(WEEK);
    expect(pack.manifest.revisions.find((x) => x.pieceId === "LDG-03")).toBeUndefined();
    expect(pack.manifest.skipped).toContainEqual({ pieceId: "LDG-03", reason: "not_approved" });
  });
});
