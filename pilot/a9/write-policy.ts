// Write-request policy for the A9 local pilot (STUDIO-P0-PILOT-ORIGIN-01). Pure: it decides from request metadata and the
// server's own trusted origin, and never reads a body or touches state. Synthetic loopback pilot only.
// Only POST is a write in this server; other methods are not write routes and are left to the router.

export type HeaderValue = string | string[] | undefined;

export interface WriteRequestMeta {
  method: string;
  origin: HeaderValue;
  contentType: HeaderValue;
  contentEncoding?: HeaderValue;
  secFetchSite?: HeaderValue;
}

export type WriteVerdict = { allowed: true } | { allowed: false; status: 403 | 415; message: string };

type Single = { kind: "absent" } | { kind: "present"; value: string } | { kind: "repeated" };

function single(v: HeaderValue): Single {
  if (v === undefined) return { kind: "absent" };
  if (Array.isArray(v)) return v.length === 1 ? { kind: "present", value: v[0]! } : { kind: "repeated" };
  return { kind: "present", value: v };
}

/** True only for application/json, optionally with exactly charset=utf-8 and nothing else. */
export function isJsonMediaType(raw: string): boolean {
  const [type = "", ...params] = raw.split(";").map((p) => p.trim());
  if (type.toLowerCase() !== "application/json") return false;
  if (params.length === 0) return true;
  return params.length === 1 && /^charset=(utf-8|"utf-8")$/i.test(params[0]!);
}

/**
 * Decides whether a write request may proceed. `trustedOrigin` must be the server's own origin, built from its bound
 * address and port (for example http://127.0.0.1:<port>). It must never come from the request's Host or from the UI.
 * Refusal order: Origin, then media type, then content encoding, then Fetch Metadata.
 */
export function evaluateWriteRequest(meta: WriteRequestMeta, trustedOrigin: string): WriteVerdict {
  if (meta.method !== "POST") return { allowed: true };

  const origin = single(meta.origin);
  if (origin.kind === "absent") return { allowed: false, status: 403, message: "Write refused: Origin header is missing" };
  if (origin.kind === "repeated" || origin.value !== trustedOrigin) {
    return { allowed: false, status: 403, message: "Write refused: Origin is not this server" };
  }

  const type = single(meta.contentType);
  if (type.kind !== "present" || !isJsonMediaType(type.value)) {
    return { allowed: false, status: 415, message: "Writes must be sent as application/json (charset=utf-8 allowed)" };
  }

  const encoding = single(meta.contentEncoding);
  if (encoding.kind !== "absent" && (encoding.kind === "repeated" || encoding.value.trim().toLowerCase() !== "identity")) {
    return { allowed: false, status: 415, message: "Write refused: request body must not be content-encoded" };
  }

  const site = single(meta.secFetchSite);
  if (site.kind === "repeated" || (site.kind === "present" && site.value !== "same-origin")) {
    return { allowed: false, status: 403, message: "Write refused: request is not same-origin" };
  }

  return { allowed: true };
}
