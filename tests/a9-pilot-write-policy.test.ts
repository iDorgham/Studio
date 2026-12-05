import { describe, it, expect } from "vitest";
import { evaluateWriteRequest, isJsonMediaType, type WriteRequestMeta } from "../pilot/a9/write-policy";

// STUDIO-P0-PILOT-ORIGIN-01. Pure metadata inputs only: no sockets, no bodies, no state. Synthetic loopback pilot.
const TRUSTED = "http://127.0.0.1:41234";

const intended: WriteRequestMeta = {
  method: "POST",
  origin: TRUSTED,
  contentType: "application/json",
  secFetchSite: "same-origin",
};

const refused = (meta: Partial<WriteRequestMeta>) => evaluateWriteRequest({ ...intended, ...meta }, TRUSTED);

describe("write policy: intended same-origin JSON writes are allowed", () => {
  it("allows the ordinary browser metadata for a same-origin JSON POST", () => {
    expect(evaluateWriteRequest(intended, TRUSTED)).toEqual({ allowed: true });
  });

  it("allows a non-browser client that sends the exact origin and JSON without Fetch Metadata", () => {
    expect(refused({ secFetchSite: undefined })).toEqual({ allowed: true });
  });

  it("allows JSON with charset=utf-8 in any letter case, and an identity content encoding", () => {
    expect(refused({ contentType: "application/json; charset=utf-8" })).toEqual({ allowed: true });
    expect(refused({ contentType: "Application/JSON ; Charset=UTF-8" })).toEqual({ allowed: true });
    expect(refused({ contentEncoding: "identity" })).toEqual({ allowed: true });
  });

  it("treats every method other than POST as outside this write policy", () => {
    expect(refused({ method: "GET", origin: undefined, contentType: undefined })).toEqual({ allowed: true });
  });
});

describe("write policy: an absent, invalid or foreign origin is refused", () => {
  it("refuses a missing Origin with 403", () => {
    expect(refused({ origin: undefined })).toMatchObject({ allowed: false, status: 403 });
  });

  it("refuses an empty Origin with 403", () => {
    expect(refused({ origin: "" })).toMatchObject({ allowed: false, status: 403 });
  });

  it.each([
    ["the same host under another name", "http://localhost:41234"],
    ["the same host with another port", "http://127.0.0.1:41235"],
    ["another scheme", "https://127.0.0.1:41234"],
    ["a trailing slash", "http://127.0.0.1:41234/"],
    ["a different host entirely", "http://example.invalid:41234"],
    ["the opaque origin", "null"],
    ["a repeated origin", ["http://127.0.0.1:41234", "http://127.0.0.1:41234"]],
  ])("refuses an Origin that is %s", (_label, origin) => {
    expect(refused({ origin })).toMatchObject({ allowed: false, status: 403 });
  });

  it("trusts only the server's own origin: the same value passed as the trusted origin is the only accepted one", () => {
    expect(evaluateWriteRequest(intended, "http://127.0.0.1:50000")).toMatchObject({ allowed: false, status: 403 });
  });
});

describe("write policy: wrong media type is refused with 415 before any body is read", () => {
  it.each([
    ["a missing content type", undefined],
    ["an empty content type", ""],
    ["plain text", "text/plain"],
    ["a form encoding", "application/x-www-form-urlencoded"],
    ["multipart", "multipart/form-data; boundary=x"],
    ["a JSON-like subtype", "application/jsonx"],
    ["a JSON type with another charset", "application/json; charset=latin1"],
    ["a JSON type with an extra parameter", "application/json; foo=bar"],
    ["a dangling parameter separator", "application/json;"],
    ["a repeated content type", ["application/json", "application/json"]],
  ])("refuses %s", (_label, contentType) => {
    expect(refused({ contentType })).toMatchObject({ allowed: false, status: 415 });
  });

  it("refuses a content-encoded body (415)", () => {
    expect(refused({ contentEncoding: "gzip" })).toMatchObject({ allowed: false, status: 415 });
    expect(refused({ contentEncoding: ["identity", "identity"] })).toMatchObject({ allowed: false, status: 415 });
  });
});

describe("write policy: other disallowed metadata is refused", () => {
  it.each(["cross-site", "same-site", "none"])("refuses Fetch Metadata Sec-Fetch-Site %s", (site) => {
    expect(refused({ secFetchSite: site })).toMatchObject({ allowed: false, status: 403 });
  });

  it("refuses a repeated Sec-Fetch-Site header", () => {
    expect(refused({ secFetchSite: ["same-origin", "same-origin"] })).toMatchObject({ allowed: false, status: 403 });
  });

  it("checks Origin before media type, so the first refusal reason is the origin", () => {
    expect(refused({ origin: undefined, contentType: "text/plain" })).toMatchObject({ status: 403 });
  });
});

describe("media type parser", () => {
  it.each([
    ["application/json", true],
    ["application/json; charset=utf-8", true],
    ["application/json;charset=\"utf-8\"", true],
    ["application/json; charset=utf-16", false],
    ["text/json", false],
    ["", false],
  ])("isJsonMediaType(%j) is %s", (raw, expected) => {
    expect(isJsonMediaType(raw)).toBe(expected);
  });
});
