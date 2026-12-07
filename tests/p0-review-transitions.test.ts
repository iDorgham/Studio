import { describe, it, expect } from "vitest";
import { createTestStudio } from "@studio/testing";
import { ConflictError, ForbiddenError, ValidationError } from "@studio/core";

// STUDIO-P0-LODGE-WEEK-01, acceptance 1 and 2 (synthetic only). Spec: docs/specs/p0-spec.md section 2 "Review transitions".
// LDG-03 is the only non-blocked piece in the 2027-01-04 week; it carries Arabic text, so the owner reviews each exact revision first.
const WEEK = "2027-01-04";
const STAFF = "lodge-staff";
const EDIT = "Synthetic edited line.";
const NOTE = "Synthetic: tighten the greeting line.";

describe("P0 review transitions: save, explicit submit, owner-only final approval", () => {
  it("saving a draft keeps it draft: a save never submits", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const base = s.getPiece("LDG-03").latestRevisionId;
    s.saveRevision("LDG-03", { baseRevisionId: base, fields: { caption_en: EDIT } });
    expect(s.getPiece("LDG-03").status).toBe("draft");
  });

  it("an identical save is a no-op: same revision, status unchanged", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const base = s.getRevision(s.getPiece("LDG-03").latestRevisionId);
    const again = s.saveRevision("LDG-03", { baseRevisionId: base.id, fields: { caption_en: base.fields.caption_en } });
    expect(again.id).toBe(base.id);
    expect(s.getPiece("LDG-03").status).toBe("draft");
  });

  it("explicit submit moves the current revision to in_review; a non-latest revision is a conflict", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const r0 = s.getPiece("LDG-03").latestRevisionId;
    const r1 = s.saveRevision("LDG-03", { baseRevisionId: r0, fields: { caption_en: EDIT } });
    expect(() => s.review.submit("LDG-03", r0)).toThrow(ConflictError);
    expect(s.review.submit("LDG-03", r1.id).status).toBe("in_review");
    expect(s.getPiece("LDG-03").status).toBe("in_review");
  });

  it("an edit to an in-review piece creates a new draft, which must be resubmitted explicitly", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const r0 = s.getPiece("LDG-03").latestRevisionId;
    s.review.submit("LDG-03", r0);
    const r1 = s.saveRevision("LDG-03", { baseRevisionId: r0, fields: { caption_en: EDIT } });
    expect(s.getPiece("LDG-03").status).toBe("draft");
    expect(s.review.submit("LDG-03", r1.id).status).toBe("in_review");
  });

  it("only the owner gives final approval: an in-scope staff member and an agent are refused", () => {
    const { studio, dorgham } = createTestStudio({ members: [{ id: STAFF, name: "Lodge staff (synthetic)" }] });
    studio.team.grant(dorgham, STAFF, "content.draft", "lodge");
    const agent = studio.team.registerAgent(dorgham, { name: "synthetic-drafter", adapterId: "fake-text", accountableMemberId: dorgham });
    studio.team.grant(dorgham, agent, "content.draft", "lodge");
    const owner = studio.session(dorgham).forClient("lodge");
    const rev = owner.getPiece("LDG-03").latestRevisionId;
    expect(() => studio.session(STAFF).forClient("lodge").approvals.approve("LDG-03", rev)).toThrow(ForbiddenError);
    expect(() => studio.session(agent).forClient("lodge").approvals.approve("LDG-03", rev)).toThrow(ForbiddenError);
    expect(owner.approvals.get("LDG-03")).toBeNull();
    owner.arabic.markReviewed(rev);
    expect(owner.approvals.approve("LDG-03", rev).approvedBy).toBe(dorgham);
  });

  it("an edit after approval keeps the old approval in history; the edited draft is not exported until approved again", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const r0 = s.getPiece("LDG-03").latestRevisionId;
    s.arabic.markReviewed(r0);
    const approval = s.approvals.approve("LDG-03", r0);
    const r1 = s.saveRevision("LDG-03", { baseRevisionId: r0, fields: { caption_en: EDIT } });
    expect(s.getPiece("LDG-03").status).toBe("draft");
    expect(s.approvals.get("LDG-03")?.id).toBe(approval.id); // history kept
    expect(s.approvals.get("LDG-03")?.revisionId).toBe(r0);
    expect(s.exports.build(WEEK).manifest.skipped).toContainEqual({ pieceId: "LDG-03", reason: "not_approved" });
    expect(s.exports.build(WEEK).manifest.revisions.map((x) => x.pieceId)).not.toContain("LDG-03");
    s.review.submit("LDG-03", r1.id);
    s.arabic.markReviewed(r1.id); // the edited revision still carries Arabic text: a fresh owner review of that exact revision
    s.approvals.approve("LDG-03", r1.id);
    expect(s.exports.build(WEEK).manifest.revisions.map((x) => x.pieceId)).toEqual(["LDG-03"]);
  });

  it("the export lists the approved piece once, keeps blocked pieces as separate skips, and repeats the same packHash", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const r0 = s.getPiece("LDG-03").latestRevisionId;
    s.arabic.markReviewed(r0);
    s.approvals.approve("LDG-03", r0);
    const first = s.exports.build(WEEK).manifest;
    const second = s.exports.build(WEEK).manifest;
    expect(first.revisions.map((x) => x.pieceId)).toEqual(["LDG-03"]);
    expect(first.skipped).toEqual([
      { pieceId: "LDG-02", reason: "blocked" },
      { pieceId: "LDG-04", reason: "blocked" },
    ]);
    expect(first.packHash).toBe(second.packHash);
  });
});

describe("P0 internal review request: owner requests changes, edit, explicit resubmit (STUDIO-P0-LODGE-WEEK-01)", () => {
  const inReview = () => {
    const ctx = createTestStudio();
    const s = ctx.studio.session(ctx.dorgham).forClient("lodge");
    const r0 = s.getPiece("LDG-03").latestRevisionId;
    s.review.submit("LDG-03", r0);
    return { ...ctx, s, r0 };
  };

  it("the owner requests changes on the exact in-review revision: status draft, same revision, note kept with owner and time", () => {
    const { s, dorgham, r0 } = inReview();
    const piece = s.review.requestChanges("LDG-03", r0, NOTE);
    expect(piece.status).toBe("draft");
    expect(piece.latestRevisionId).toBe(r0); // requesting changes creates no revision
    expect(piece.reviewRequest).toEqual({ revisionId: r0, note: NOTE, requestedBy: dorgham, requestedAt: expect.any(String) });
    expect(s.getPiece("LDG-03").reviewRequest?.note).toBe(NOTE);
  });

  it("the note is validated: blank or over 500 characters is refused and nothing changes", () => {
    const { s, r0 } = inReview();
    expect(() => s.review.requestChanges("LDG-03", r0, "   ")).toThrow(ValidationError);
    expect(() => s.review.requestChanges("LDG-03", r0, "x".repeat(501))).toThrow(ValidationError);
    expect(s.getPiece("LDG-03").status).toBe("in_review");
    expect(s.getPiece("LDG-03").reviewRequest).toBeUndefined();
  });

  it("requesting changes needs the exact latest revision in review: a draft is refused", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const r0 = s.getPiece("LDG-03").latestRevisionId;
    expect(() => s.review.requestChanges("LDG-03", r0, NOTE)).toThrow(ConflictError);
  });

  it("only the owner requests changes: an in-scope staff member and an agent are refused", () => {
    const { studio, dorgham } = createTestStudio({ members: [{ id: STAFF, name: "Lodge staff (synthetic)" }] });
    const r0 = studio.session(dorgham).forClient("lodge").getPiece("LDG-03").latestRevisionId;
    studio.session(dorgham).forClient("lodge").review.submit("LDG-03", r0);
    studio.team.grant(dorgham, STAFF, "content.draft", "lodge");
    const agent = studio.team.registerAgent(dorgham, { name: "synthetic-drafter", adapterId: "fake-text", accountableMemberId: dorgham });
    studio.team.grant(dorgham, agent, "content.draft", "lodge");
    expect(() => studio.session(STAFF).forClient("lodge").review.requestChanges("LDG-03", r0, NOTE)).toThrow(ForbiddenError);
    expect(() => studio.session(agent).forClient("lodge").review.requestChanges("LDG-03", r0, NOTE)).toThrow(ForbiddenError);
  });

  it("the unchanged revision cannot be resubmitted or approved after changes were requested", () => {
    const { s, r0 } = inReview();
    s.review.requestChanges("LDG-03", r0, NOTE);
    expect(() => s.review.submit("LDG-03", r0)).toThrow(ConflictError);
    s.arabic.markReviewed(r0);
    expect(() => s.approvals.approve("LDG-03", r0)).toThrow(ConflictError);
    expect(s.approvals.get("LDG-03")).toBeNull();
  });

  it("an edit creates a new draft; saving does not submit; only the explicit resubmit of the new exact revision returns it to review, and the owner approves it after Arabic review", () => {
    const { s, r0 } = inReview();
    s.review.requestChanges("LDG-03", r0, NOTE);
    const r1 = s.saveRevision("LDG-03", { baseRevisionId: r0, fields: { caption_en: EDIT } });
    expect(s.getPiece("LDG-03").latestRevisionId).toBe(r1.id);
    expect(s.getPiece("LDG-03").status).toBe("draft");
    expect(s.saveRevision("LDG-03", { baseRevisionId: r1.id, fields: { caption_en: EDIT } }).id).toBe(r1.id); // no-op save
    expect(s.getPiece("LDG-03").status).toBe("draft");
    expect(s.review.submit("LDG-03", r1.id).status).toBe("in_review");
    s.arabic.markReviewed(r1.id);
    expect(s.approvals.approve("LDG-03", r1.id).revisionId).toBe(r1.id);
  });

  it("the export keeps only the approved current revision, lists skips, and never contains the internal note", () => {
    const { s, r0 } = inReview();
    s.review.requestChanges("LDG-03", r0, NOTE);
    const r1 = s.saveRevision("LDG-03", { baseRevisionId: r0, fields: { caption_en: EDIT } });
    s.review.submit("LDG-03", r1.id);
    s.arabic.markReviewed(r1.id);
    s.approvals.approve("LDG-03", r1.id);
    const pack = s.exports.build(WEEK);
    expect(pack.manifest.revisions.map((x) => x.pieceId)).toEqual(["LDG-03"]);
    expect(pack.manifest.skipped).toEqual([
      { pieceId: "LDG-02", reason: "blocked" },
      { pieceId: "LDG-04", reason: "blocked" },
    ]);
    expect(JSON.stringify(pack)).not.toContain(NOTE);
    expect(s.exports.build(WEEK).manifest.packHash).toBe(pack.manifest.packHash);
  });

  it("the client decision path is unchanged: a changes_requested client decision reopens its own fields and carries no internal note", () => {
    const { s, r0 } = inReview();
    s.review.requestChanges("LDG-03", r0, NOTE);
    const r1 = s.saveRevision("LDG-03", { baseRevisionId: r0, fields: { caption_en: EDIT } });
    s.review.submit("LDG-03", r1.id);
    s.arabic.markReviewed(r1.id);
    const approval = s.approvals.approve("LDG-03", r1.id);
    const decision = s.clientDecisions.record({ approvalId: approval.id, channel: "whatsapp", outcome: "changes_requested", note: "Synthetic client note", fieldsRequested: ["caption_en"] });
    expect(s.getPiece("LDG-03").status).toBe("changes_requested");
    expect(s.getPiece("LDG-03").reopenedFields).toEqual(["caption_en"]);
    expect(decision.note).toBe("Synthetic client note");
    expect(JSON.stringify(decision)).not.toContain(NOTE);
  });
});
