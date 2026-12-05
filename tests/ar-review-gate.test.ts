import { describe, it, expect } from "vitest";
import { createTestStudio } from "@studio/testing";
import { ConflictError, ForbiddenError } from "@studio/core";

// A32 and A36 (README: "Arabic output is a draft until a human reviews it"). An approval that covers non-empty Arabic
// requires a human review of that exact revision. English-only revisions keep the normal approval path.
describe("Arabic review gate before approval", () => {
  it("refuses approval of a revision with Arabic text until a human reviews that exact revision; the refusal changes nothing", () => {
    const { studio, dorgham } = createTestStudio();
    const lodge = studio.session(dorgham).forClient("lodge");
    const rev = lodge.saveRevision("LDG-03", {
      baseRevisionId: lodge.getPiece("LDG-03").latestRevisionId,
      fields: { caption_en: "Synthetic English line.", caption_ar: "(تجريبي) سطر عربي." },
    });
    const before = lodge.getPiece("LDG-03");

    expect(() => lodge.approvals.approve("LDG-03", rev.id)).toThrow(ConflictError);
    expect(lodge.getPiece("LDG-03")).toEqual(before);
    expect(lodge.approvals.get("LDG-03")).toBeNull();
    expect(studio.externalEffects()).toEqual([]);

    lodge.arabic.markReviewed(rev.id);
    expect(lodge.approvals.approve("LDG-03", rev.id).revisionId).toBe(rev.id);
  });

  it("editing the Arabic after review leaves the new revision unreviewed, so it cannot be approved until reviewed again", () => {
    const { studio, dorgham } = createTestStudio();
    const lodge = studio.session(dorgham).forClient("lodge");
    const first = lodge.saveRevision("LDG-03", {
      baseRevisionId: lodge.getPiece("LDG-03").latestRevisionId,
      fields: { caption_en: "Synthetic English line.", caption_ar: "(تجريبي) سطر عربي." },
    });
    lodge.arabic.markReviewed(first.id);
    const second = lodge.saveRevision("LDG-03", {
      baseRevisionId: first.id,
      fields: { caption_ar: "(تجريبي) سطر عربي معدّل." },
    });
    expect(second.arabicReviewed).toBe(false);
    expect(() => lodge.approvals.approve("LDG-03", second.id)).toThrow(ConflictError);

    lodge.arabic.markReviewed(second.id);
    expect(lodge.approvals.approve("LDG-03", second.id).revisionId).toBe(second.id);
  });

  it("an English-only revision is approved on the normal path with no Arabic review", () => {
    const { studio, dorgham } = createTestStudio();
    const lodge = studio.session(dorgham).forClient("lodge");
    // LDG-07 has no Arabic caption in the fixture ("(not drafted)").
    expect(lodge.getPiece("LDG-07").status).toBe("draft");
    const rev = lodge.getRevision(lodge.getPiece("LDG-07").latestRevisionId);
    expect(rev.fields.caption_ar).toBeUndefined();
    expect(lodge.approvals.approve("LDG-07", rev.id).revisionId).toBe(rev.id);
  });

  it("an agent cannot set the Arabic review or approve, and its refused attempts change nothing", () => {
    const { studio, dorgham } = createTestStudio();
    const agent = studio.team.registerAgent(dorgham, { name: "synthetic-drafter", adapterId: "fake-text", accountableMemberId: dorgham });
    studio.team.grant(dorgham, agent, "content.draft", "lodge");
    const owner = studio.session(dorgham).forClient("lodge");
    const rev = owner.saveRevision("LDG-03", {
      baseRevisionId: owner.getPiece("LDG-03").latestRevisionId,
      fields: { caption_en: "Synthetic English line.", caption_ar: "(تجريبي) سطر عربي." },
    });
    const asAgent = studio.session(agent).forClient("lodge");
    const before = owner.getPiece("LDG-03");

    expect(() => asAgent.arabic.markReviewed(rev.id)).toThrow(ForbiddenError);
    expect(() => asAgent.approvals.approve("LDG-03", rev.id)).toThrow(ForbiddenError);
    expect(owner.getRevision(rev.id).arabicReviewed).toBe(false);
    expect(owner.getPiece("LDG-03")).toEqual(before);
  });
});
