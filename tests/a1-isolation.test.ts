import { describe, it, expect } from "vitest";
import { createTestStudio } from "@studio/testing";
import { NotFoundError } from "@studio/core";

// A1 [P0] Client isolation
describe("A1 client isolation", () => {
  it("loads 11 pieces per client and never mixes them", () => {
    const { studio, dorgham } = createTestStudio();
    const lodge = studio.session(dorgham).forClient("lodge").listPieces();
    const friends = studio.session(dorgham).forClient("friends").listPieces();
    expect(lodge).toHaveLength(11);
    expect(friends).toHaveLength(11);
    expect(lodge.every((p) => p.id.startsWith("LDG-") && p.clientId === "lodge")).toBe(true);
    expect(friends.every((p) => p.id.startsWith("FRD-") && p.clientId === "friends")).toBe(true);
  });

  it("an out-of-scope id is indistinguishable from a missing id", () => {
    const { studio, dorgham } = createTestStudio();
    const friends = studio.session(dorgham).forClient("friends");
    const crossErr = (() => { try { friends.getPiece("LDG-03"); } catch (e) { return e; } })();
    const missingErr = (() => { try { friends.getPiece("ZZZ-99"); } catch (e) { return e; } })();
    expect(crossErr).toBeInstanceOf(NotFoundError);
    expect(missingErr).toBeInstanceOf(NotFoundError);
    expect((crossErr as Error).message).toBe((missingErr as Error).message);
  });

  it("cannot read, edit or approve another client's revision through this scope", () => {
    const { studio, dorgham } = createTestStudio();
    const lodge = studio.session(dorgham).forClient("lodge");
    const friends = studio.session(dorgham).forClient("friends");
    const lodgeRev = lodge.getPiece("LDG-03").latestRevisionId;
    expect(() => friends.getRevision(lodgeRev)).toThrow(NotFoundError);
    expect(() => friends.saveRevision("LDG-03", { baseRevisionId: lodgeRev, fields: { caption_en: "x" } })).toThrow(NotFoundError);
    expect(() => friends.approvals.approve("LDG-03", lodgeRev)).toThrow(NotFoundError);
  });

  it("a member without membership in a client cannot open that client, and the error equals 'no such client'", () => {
    const { studio, dorgham } = createTestStudio();
    const agent = studio.team.registerAgent(dorgham, { name: "agent", adapterId: "fake-text", accountableMemberId: dorgham });
    studio.team.grant(dorgham, agent, "content.draft", "friends");
    const a = (() => { try { studio.session(agent).forClient("lodge"); } catch (e) { return e as Error; } })();
    const b = (() => { try { studio.session(agent).forClient("no-such-client"); } catch (e) { return e as Error; } })();
    expect(a).toBeInstanceOf(NotFoundError);
    expect(a?.message).toBe(b?.message);
  });

  it("friends export contains no Lodge data", () => {
    const { studio, dorgham } = createTestStudio();
    const friends = studio.session(dorgham).forClient("friends");
    const pack = friends.exports.build("2027-01-04");
    const blob = JSON.stringify(pack);
    expect(blob).not.toMatch(/LDG-|The Lodge|lodge/i);
  });

  it("All clients view is labelled and read-only", () => {
    const { studio, dorgham } = createTestStudio();
    const all = studio.session(dorgham).allClients();
    const rows = all.listPieces();
    expect(rows).toHaveLength(22);
    expect(new Set(rows.map((r) => r.clientLabel)).size).toBe(2);
    for (const name of ["saveRevision", "approve", "record", "build", "applyComments"]) {
      expect((all as unknown as Record<string, unknown>)[name]).toBeUndefined();
    }
  });
});
