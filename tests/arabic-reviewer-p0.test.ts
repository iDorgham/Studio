import { describe, it, expect } from "vitest";
import { createTestStudio } from "@studio/testing";
import { ConflictError, ForbiddenError, ValidationError, createStudio } from "@studio/core";

// P0 Arabic reviewer: the owner only (Dorgham). Identity comes from the owner marker in trusted runtime state, never from a
// name, an alias, a UI value or a caller-supplied role. Staff in scope and agents cannot set Arabic reviewed.
const AR = "(تجريبي) سطر عربي للمراجعة.";
const STAFF = "friends-staff";

describe("P0 Arabic reviewer is the owner only", () => {
  it("the owner marks the exact revision reviewed, and approval then succeeds", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const rev = s.saveRevision("LDG-03", { baseRevisionId: s.getPiece("LDG-03").latestRevisionId, fields: { caption_ar: AR } });
    expect(s.arabic.markReviewed(rev.id).arabicReviewed).toBe(true);
    expect(s.approvals.approve("LDG-03", rev.id).revisionId).toBe(rev.id);
  });

  it("an in-scope staff human cannot set Arabic reviewed, and the Arabic revision stays unapproved", () => {
    const { studio, dorgham } = createTestStudio({ members: [{ id: STAFF, name: "Lodge staff (synthetic)" }] });
    studio.team.grant(dorgham, STAFF, "research.read", "lodge");
    studio.team.grant(dorgham, STAFF, "content.draft", "lodge");
    const owner = studio.session(dorgham).forClient("lodge");
    const rev = owner.saveRevision("LDG-03", { baseRevisionId: owner.getPiece("LDG-03").latestRevisionId, fields: { caption_ar: AR } });
    const staff = studio.session(STAFF).forClient("lodge");
    const before = owner.getPiece("LDG-03");

    expect(() => staff.arabic.markReviewed(rev.id)).toThrow(ForbiddenError);
    expect(owner.getRevision(rev.id).arabicReviewed).toBe(false);
    expect(() => staff.approvals.approve("LDG-03", rev.id)).toThrow(ForbiddenError); // P0: final approval is owner-only (run137)
    expect(owner.getPiece("LDG-03")).toEqual(before);
    expect(owner.approvals.get("LDG-03")).toBeNull();
  });

  it("an agent in scope cannot set Arabic reviewed", () => {
    const { studio, dorgham } = createTestStudio();
    const agent = studio.team.registerAgent(dorgham, { name: "synthetic-drafter", adapterId: "fake-text", accountableMemberId: dorgham });
    studio.team.grant(dorgham, agent, "content.draft", "lodge");
    const owner = studio.session(dorgham).forClient("lodge");
    const rev = owner.saveRevision("LDG-03", { baseRevisionId: owner.getPiece("LDG-03").latestRevisionId, fields: { caption_ar: AR } });
    expect(() => studio.session(agent).forClient("lodge").arabic.markReviewed(rev.id)).toThrow(ForbiddenError);
  });

  it("a later Arabic edit needs the owner to review the new revision, and an English-only revision needs no review", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const first = s.saveRevision("LDG-03", { baseRevisionId: s.getPiece("LDG-03").latestRevisionId, fields: { caption_ar: AR } });
    s.arabic.markReviewed(first.id);
    const second = s.saveRevision("LDG-03", { baseRevisionId: first.id, fields: { caption_ar: "(تجريبي) تعديل." } });
    expect(() => s.approvals.approve("LDG-03", second.id)).toThrow(ConflictError);
    s.arabic.markReviewed(second.id);
    expect(s.approvals.approve("LDG-03", second.id).revisionId).toBe(second.id);
    // English-only path: LDG-07 has no Arabic text, so approval does not need a review.
    expect(s.approvals.approve("LDG-07", s.getPiece("LDG-07").latestRevisionId).revisionId).toBe(s.getPiece("LDG-07").latestRevisionId);
  });

  it("P0 allows exactly one owner: a second owner-like member is refused when the store is seeded", () => {
    expect(() => createTestStudio({ members: [{ id: "second-owner", name: "Second (synthetic)", role: "owner" }] })).toThrow(ValidationError);
  });

  it("P0 requires exactly one owner: a fresh seed with no owner is refused, so no client is left without an owner", () => {
    const clock = { now: () => "2027-01-04T08:00:00+02:00", set() {} };
    expect(() => createStudio({ clock, providers: {}, seed: { members: [{ id: STAFF, name: "Lodge staff (synthetic)" }], clients: [] } })).toThrow(ValidationError);
  });
});
