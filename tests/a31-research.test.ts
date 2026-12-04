import { describe, it, expect } from "vitest";
import { createTestStudio } from "@studio/testing";
import type { TestContext } from "@studio/testing";
import { ValidationError } from "@studio/core";

const agentFor = (ctx: TestContext) => {
  const a = ctx.studio.team.registerAgent(ctx.dorgham, { name: "text-agent", adapterId: "fake-text", accountableMemberId: ctx.dorgham });
  ctx.studio.team.grant(ctx.dorgham, a, "content.draft", "lodge");
  ctx.studio.team.grant(ctx.dorgham, a, "research.read", "lodge");
  return a;
};

// A31 [P0] Research evidence and approval
describe("A31 research evidence", () => {
  it("rejects a finding that lacks required citation fields and names them", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    try { s.research.addFinding({ finding: "Trend X" }); expect.unreachable(); }
    catch (e) {
      expect(e).toBeInstanceOf(ValidationError);
      expect((e as ValidationError).fields).toEqual(expect.arrayContaining(["category", "source", "accessed", "evidenceState", "confidence", "caveat", "suggestedAction"]));
    }
  });

  it("the fixture brief carries all four categories and all five evidence states", () => {
    const { studio, dorgham } = createTestStudio();
    const f = studio.session(dorgham).forClient("lodge").research.listFindings();
    expect(new Set(f.map((x) => x.category))).toEqual(new Set(["market_trends", "seasonal_events", "competitor_observations", "client_performance"]));
    expect(new Set(f.map((x) => x.evidenceState))).toEqual(new Set(["verified", "operator-provided", "conflicting", "stale", "unverified-unavailable"]));
  });

  it("only verified, current evidence can support a factual claim; operator approval does not upgrade it", () => {
    const { studio, dorgham } = createTestStudio();
    const s = studio.session(dorgham).forClient("lodge");
    for (const id of ["R-02", "R-03", "R-04", "R-05"]) s.research.decide(id, "accepted", "operator accepts");
    expect(s.claims.validate({ text: "Coptic Christmas is on 7 Jan.", evidenceIds: ["R-01"] }).ok).toBe(true);
    for (const id of ["R-02", "R-03", "R-04", "R-05"]) {
      expect(s.claims.validate({ text: "claim", evidenceIds: [id] })).toEqual({ ok: false, reason: "evidence_not_verified" });
      expect(s.research.listFindings().find((x) => x.id === id)!.evidenceState).not.toBe("verified");
    }
    expect(s.claims.validate({ text: "claim", evidenceIds: [] })).toEqual({ ok: false, reason: "evidence_missing" });
  });

  it("evidence becomes stale after its review-by date", () => {
    const ctx = createTestStudio();
    const s = ctx.studio.session(ctx.dorgham).forClient("lodge");
    expect(s.research.listFindings().find((x) => x.id === "R-01")!.evidenceState).toBe("verified");
    ctx.clock.set("2027-01-08T09:00:00+02:00"); // R-01 review_by is 2027-01-06
    expect(s.research.listFindings().find((x) => x.id === "R-01")!.evidenceState).toBe("stale");
    expect(s.claims.validate({ text: "claim", evidenceIds: ["R-01"] }).ok).toBe(false);
  });

  it("only operator-accepted insights reach the drafter, and used insights are linked to the revision", async () => {
    const ctx = createTestStudio(); agentFor(ctx);
    const s = ctx.studio.session(ctx.dorgham).forClient("lodge");
    s.research.decide("R-01", "accepted");
    s.research.decide("R-02", "held");
    s.research.decide("R-03", "rejected"); // R-04, R-05 stay undecided
    ctx.fakeText.nextOutput({ proposals: [{ pieceId: "LDG-03", fields: { caption_en: "Draft" } }] });
    const revs = await s.content.draftWeek({ weekStart: "2027-01-04" });
    expect(ctx.fakeText.requests[0]!.insightIds).toEqual(["R-01"]);
    expect(revs.flatMap((r) => r.insightIds)).toEqual(expect.arrayContaining(["R-01"]));
    expect(revs.flatMap((r) => r.insightIds)).not.toContain("R-02");
  });

  it("the operator may draft with no accepted insight", async () => {
    const ctx = createTestStudio(); agentFor(ctx);
    const s = ctx.studio.session(ctx.dorgham).forClient("lodge");
    ctx.fakeText.nextOutput({ proposals: [{ pieceId: "LDG-03", fields: { caption_en: "Evergreen" } }] });
    await expect(s.content.draftWeek({ weekStart: "2027-01-04" })).resolves.toBeDefined();
    expect(ctx.fakeText.requests[0]!.insightIds).toEqual([]);
  });

  it("decision, reviewer and date are recorded", () => {
    const ctx = createTestStudio();
    const s = ctx.studio.session(ctx.dorgham).forClient("lodge");
    const f = s.research.decide("R-04", "held", "ask venue");
    expect(f.decision).toBe("held");
    expect(f.decidedBy).toBe(ctx.dorgham);
    expect(f.decidedAt).toBeTruthy();
  });
});
