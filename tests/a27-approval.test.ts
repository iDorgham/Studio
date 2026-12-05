import { describe, it, expect } from "vitest";
import { createTestStudio } from "@studio/testing";
import { ConflictError, ForbiddenError, NotFoundError } from "@studio/core";

// A27 [P0] Approval replay and authority
describe("A27 approval authority", () => {
  it("approve + export emit no publish, paid, message or connection effect", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const r0 = s.getPiece("LDG-03").latestRevisionId;
    s.arabic.markReviewed(r0); // LDG-03 has Arabic text, so a human reviews this exact revision first (A32)
    s.approvals.approve("LDG-03", r0);
    s.exports.build("2027-01-04");
    expect(studio.externalEffects()).toEqual([]);
  });

  it("editing invalidates approval for the changed revision only", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    const r = s.getPiece("LDG-03").latestRevisionId;
    s.arabic.markReviewed(r);
    s.approvals.approve("LDG-03", r);
    const r2 = s.saveRevision("LDG-03", { baseRevisionId: r, fields: { caption_en: "edited" } });
    expect(() => s.approvals.approve("LDG-03", r)).toThrow(ConflictError); // r is no longer the latest
    expect(s.getPiece("LDG-03").approvedRevisionId).toBe(r); // r2 is not approved
    expect(s.getPiece("LDG-03").latestRevisionId).toBe(r2.id);
  });

  it("a blocked piece cannot be approved", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    expect(() => s.approvals.approve("LDG-02", s.getPiece("LDG-02").latestRevisionId)).toThrow(ConflictError);
  });

  it("one client's approval cannot authorize the other client's work", () => {
    const { studio, dorgham } = createTestStudio();
    const lodge = studio.session(dorgham).forClient("lodge");
    const friends = studio.session(dorgham).forClient("friends");
    lodge.arabic.markReviewed(lodge.getPiece("LDG-03").latestRevisionId);
    const a = lodge.approvals.approve("LDG-03", lodge.getPiece("LDG-03").latestRevisionId);
    expect(() => friends.clientDecisions.record({ approvalId: a.id, channel: "whatsapp", outcome: "approved", note: "x" })).toThrow(NotFoundError);
  });

  it("an agent cannot approve, even with content.draft", () => {
    const { studio, dorgham } = createTestStudio();
    const agent = studio.team.registerAgent(dorgham, { name: "a", adapterId: "fake-text", accountableMemberId: dorgham });
    studio.team.grant(dorgham, agent, "content.draft", "lodge");
    const s = studio.session(agent).forClient("lodge");
    expect(() => s.approvals.approve("LDG-03", s.getPiece("LDG-03").latestRevisionId)).toThrow(ForbiddenError);
  });
});
