import type { Studio, MemberId, Fields } from "@studio/core";
export interface TextRequest { instructions: string; untrustedData: string[]; targets: { pieceId: string; fields: (keyof Fields)[] }[]; insightIds: string[] }
export interface TestContext {
  studio: Studio;
  dorgham: MemberId;
  clock: { now(): string; set(iso: string): void };
  fakeText: { requests: TextRequest[]; nextOutput(o: unknown): void };
  fetchTransport: { requests: { method: string; url: string }[]; respond(url: string, r: { status: number; body?: string; headers?: Record<string, string> }): void };
}
/** Seeds: Dorgham (human, all approvals), clients "lodge" and "friends" loaded from fixtures/ (11 pieces each),
 *  Lodge research brief (R-01..R-05), a fake text adapter id "fake-text", a fake fetch transport. No agents registered. Clock default 2027-01-04T08:00:00+02:00. */
export function createTestStudio(_opts?: { now?: string }): TestContext { throw new Error("NOT_IMPLEMENTED"); }
