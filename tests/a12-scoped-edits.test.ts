import { describe, it, expect } from "vitest";
import { createTestStudio } from "@studio/testing";
import type { TestContext } from "@studio/testing";

function withContentAgent(ctx: TestContext) {
  const agent = ctx.studio.team.registerAgent(ctx.dorgham, { name: "text-agent", adapterId: "fake-text", accountableMemberId: ctx.dorgham });
  ctx.studio.team.grant(ctx.dorgham, agent, "content.draft", "lodge");
  return agent;
}

// A12 [P0] Scoped batch edits (re-tagged to Lodge drafts; Friends is only the unchanged-control)
describe("A12 scoped batch edits", () => {
  it("five comments across three drafts change only the requested fields, and nothing is applied until accepted", async () => {
    const ctx = createTestStudio(); withContentAgent(ctx);
    const s = ctx.studio.session(ctx.dorgham).forClient("lodge");
    const friendsBefore = ctx.studio.session(ctx.dorgham).forClient("friends").listPieces().map((p) => p.latestRevisionId);
    const before = Object.fromEntries(["LDG-02", "LDG-03", "LDG-04"].map((id) => [id, s.getRevision(s.getPiece(id).latestRevisionId)]));
    ctx.fakeText.nextOutput({ proposals: [
      { pieceId: "LDG-03", fields: { caption_en: "Warm wishes from The Lodge." } },
      { pieceId: "LDG-02", fields: { caption_en: "Slow-cooked, started before service." } },
      { pieceId: "LDG-02", fields: { title: "Dish of the week" } },
    ] });
    const set = await s.content.applyComments([
      { pieceId: "LDG-03", field: "caption_en", instruction: "warmer" },
      { pieceId: "LDG-02", field: "caption_en", instruction: "mention it starts before service" },
      { pieceId: "LDG-02", field: "title", instruction: "shorter" },
      { pieceId: "LDG-04", field: "caption_en", instruction: "shorter" },
      { pieceId: "LDG-04", field: "caption_en", instruction: "add the team names" },
    ]);
    expect(set.conflicts).toEqual([{ pieceId: "LDG-04", field: "caption_en", commentIndexes: [3, 4] }]);
    expect(set.proposals.every((p) => ["caption_en", "title"].includes(p.field))).toBe(true);
    expect(set.proposals.some((p) => p.pieceId === "LDG-04")).toBe(false); // conflicted field is held, not guessed
    for (const id of ["LDG-02", "LDG-03", "LDG-04"]) {
      expect(s.getPiece(id).latestRevisionId).toBe(before[id]!.id); // preview only
    }
    const accepted = s.content.acceptProposal(set.proposals.find((p) => p.pieceId === "LDG-03")!.id);
    expect(accepted.fields.caption_en).toBe("Warm wishes from The Lodge.");
    expect(accepted.fields.title).toBe(before["LDG-03"]!.fields.title); // caption-only comment cannot change the title
    expect(accepted.fields.caption_ar).toBe(before["LDG-03"]!.fields.caption_ar);
    expect(ctx.studio.session(ctx.dorgham).forClient("friends").listPieces().map((p) => p.latestRevisionId)).toEqual(friendsBefore);
  });

  it("an approved revision is preserved when a later comment is accepted", async () => {
    const ctx = createTestStudio(); withContentAgent(ctx);
    const s = ctx.studio.session(ctx.dorgham).forClient("lodge");
    const r1 = s.getPiece("LDG-03").latestRevisionId;
    s.arabic.markReviewed(r1); // LDG-03 has Arabic text: a human reviews the exact revision before approval (A32)
    s.approvals.approve("LDG-03", r1);
    ctx.fakeText.nextOutput({ proposals: [{ pieceId: "LDG-03", fields: { caption_en: "New text" } }] });
    const set = await s.content.applyComments([{ pieceId: "LDG-03", field: "caption_en", instruction: "new" }]);
    s.content.acceptProposal(set.proposals[0]!.id);
    expect(s.approvals.get("LDG-03")?.revisionId).toBe(r1);
    expect(s.getRevision(r1).fields.caption_en).not.toBe("New text");
  });
});
