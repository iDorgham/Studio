// Error contract. Out-of-scope resources and non-existent resources MUST be indistinguishable (NotFoundError).
export class NotFoundError extends Error { readonly code = "NOT_FOUND"; constructor() { super("Not found"); this.name = "NotFoundError"; } }
export class ForbiddenError extends Error { readonly code = "FORBIDDEN"; constructor(m = "Forbidden") { super(m); this.name = "ForbiddenError"; } }
export class CapabilityMissingError extends Error { readonly code = "CAPABILITY_MISSING"; constructor(readonly capability: string) { super(`Capability missing: ${capability}`); this.name = "CapabilityMissingError"; } }
export class ConflictError extends Error { readonly code = "CONFLICT"; constructor(m: string) { super(m); this.name = "ConflictError"; } }
export class ValidationError extends Error { readonly code = "VALIDATION"; constructor(readonly fields: string[], m = "Validation failed") { super(m); this.name = "ValidationError"; } }
export class StoreError extends Error { readonly code = "STORE"; constructor(readonly reason: "exists" | "missing" | "incompatible" | "corrupt") { super(`Store refused: ${reason}`); this.name = "StoreError"; } }
export class NotInReleaseError extends Error { readonly code = "NOT_IN_RELEASE"; constructor(m = "Not available in P0") { super(m); this.name = "NotInReleaseError"; } }
export class FetchRefusedError extends Error { readonly code = "FETCH_REFUSED"; constructor(readonly reason: "domain_not_allowlisted"|"redirect_off_allowlist"|"login_required"|"robots_disallowed"|"too_large"|"not_https"|"method_not_get"|"http_error") { super(`Fetch refused: ${reason}`); this.name = "FetchRefusedError"; } }
export class ProviderOutputError extends Error { readonly code = "PROVIDER_OUTPUT"; constructor(readonly reason: "invalid_json"|"output_cap_exceeded"|"timeout"|"schema_violation"|"nonzero_exit"|"provider_error"|"tool_use_detected", m?: string) { super(m ?? reason); this.name = "ProviderOutputError"; } }
