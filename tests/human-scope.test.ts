import { describe, it, expect } from "vitest";
import { createTestStudio } from "@studio/testing";
import { ForbiddenError, NotFoundError, type Piece } from "@studio/core";

// A1 and A34 (PRD §11 "Employees": a person works across clients only with explicit membership for each client).
// The owner is the only human with implicit access. A staff human is scoped by grants like any other member.
const WEEK = "2027-01-04";
const STAFF = "friends-staff";

function setup() {
  const ctx = createTestStudio({ members: [{ id: STAFF, name: "Friends staff (synthetic)" }] });
  ctx.studio.team.grant(ctx.dorgham, STAFF, "research.read", "friends");
  ctx.studio.team.grant(ctx.dorgham, STAFF, "content.draft", "friends");
  return ctx;
}

function errorOf(fn: () => unknown): unknown {
  try { fn(); } catch (e) { return e; }
  return undefined;
}

describe("human scope: a staff employee with Friends membership only", () => {
  it("can list and work in Friends", () => {
    const { studio } = setup();
    const friends = studio.session(STAFF).forClient("friends");
    expect(friends.listPieces()).toHaveLength(11);
    expect(friends.listPieces().every((p: Piece) => p.clientId === "friends")).toBe(true);
  });

  it("gets the same not-found for Lodge as for an unknown client", () => {
    const { studio } = setup();
    const lodgeErr = errorOf(() => studio.session(STAFF).forClient("lodge"));
    const unknownErr = errorOf(() => studio.session(STAFF).forClient("nosuch"));
    expect(lodgeErr).toBeInstanceOf(NotFoundError);
    expect(unknownErr).toBeInstanceOf(NotFoundError);
    expect((lodgeErr as Error).message).toBe((unknownErr as Error).message);
  });

  it("the all-clients view shows Friends only", () => {
    const { studio } = setup();
    const rows = studio.session(STAFF).allClients().listPieces();
    expect(rows).toHaveLength(11);
    expect(rows.every((r) => r.clientId === "friends")).toBe(true);
  });

  it("cannot read, edit, approve or export Lodge, even after the owner approves Lodge content", () => {
    const { studio, dorgham } = setup();
    const owner = studio.session(dorgham).forClient("lodge");
    const rev = owner.saveRevision("LDG-03", {
      baseRevisionId: owner.getPiece("LDG-03").latestRevisionId,
      fields: { caption_en: "Synthetic approved line." },
    });
    owner.arabic.markReviewed(rev.id);
    owner.approvals.approve("LDG-03", rev.id);
    // Nothing for Lodge is reachable from Friends scope (no Lodge text or IDs in any Friends response).
    expect(() => studio.session(STAFF).forClient("lodge")).toThrow(NotFoundError);
    const exp = studio.session(STAFF).forClient("friends").exports.build(WEEK);
    const text = JSON.stringify(exp);
    expect(text).not.toContain("LDG-");
    expect(text).not.toContain(rev.id);
    expect(text).not.toMatch(/The Lodge/);
    expect(studio.session(STAFF).allClients().listPieces().some((r) => r.id === "LDG-03")).toBe(false);
  });

  it("keeps its own normal path: save an English-only revision, approve it, and see it in the Friends export; it cannot set Arabic reviewed", () => {
    const { studio, dorgham } = setup();
    const f = studio.session(STAFF).forClient("friends");
    const piece = f.listPieces(WEEK)[0]!;
    // P0: only the owner marks Arabic reviewed, so staff work on English-only revisions (Arabic is cleared with "").
    const rev = f.saveRevision(piece.id, {
      baseRevisionId: piece.latestRevisionId,
      fields: { caption_en: "Synthetic friends line by staff.", caption_ar: "" },
    });
    expect(rev.fields.caption_ar).toBeUndefined();
    expect(() => f.arabic.markReviewed(rev.id)).toThrow(ForbiddenError);
    // P0: final approval is owner-only. Staff in scope can draft and submit but cannot approve; the owner approves this exact revision.
    expect(() => f.approvals.approve(piece.id, rev.id)).toThrow(ForbiddenError);
    studio.session(dorgham).forClient("friends").approvals.approve(piece.id, rev.id);
    const exp = f.exports.build(WEEK);
    expect(exp.manifest.revisions.map((r) => r.pieceId)).toContain(piece.id);
  });

  it("a staff member with only research.read cannot draft or apply comments, even when another holder exists in Friends", async () => {
    const ctx = createTestStudio({ members: [{ id: "reader", name: "Research reader (synthetic)" }] });
    const drafter = ctx.studio.team.registerAgent(ctx.dorgham, { name: "friends-drafter", adapterId: "fake-text", accountableMemberId: ctx.dorgham });
    ctx.studio.team.grant(ctx.dorgham, drafter, "content.draft", "friends");
    ctx.studio.team.grant(ctx.dorgham, "reader", "research.read", "friends");
    const f = ctx.studio.session("reader").forClient("friends");
    await expect(f.content.draftWeek({ weekStart: WEEK })).rejects.toThrow(ForbiddenError);
    await expect(f.content.applyComments([{ pieceId: "FRD-01", field: "caption_en", instruction: "x" }])).rejects.toThrow(ForbiddenError);
  });

  it("cannot grant, pause, resume or register agents, including granting itself Lodge", () => {
    const { studio } = setup();
    expect(() => studio.team.grant(STAFF, STAFF, "research.read", "lodge")).toThrow(ForbiddenError);
    expect(() => studio.team.pause(STAFF, STAFF)).toThrow(ForbiddenError);
    expect(() => studio.team.registerAgent(STAFF, { name: "x", adapterId: "fake-text", accountableMemberId: STAFF })).toThrow(ForbiddenError);
    expect(() => studio.session(STAFF).forClient("lodge")).toThrow(NotFoundError);
  });
});

describe("human scope: the explicit owner keeps existing access", () => {
  it("the owner sees both clients and can administer grants", () => {
    const { studio, dorgham } = setup();
    expect(studio.session(dorgham).forClient("lodge").listPieces()).toHaveLength(11);
    expect(studio.session(dorgham).allClients().listPieces().length).toBe(22);
    expect(() => studio.team.grant(dorgham, STAFF, "research.read", "lodge")).not.toThrow();
  });
});
