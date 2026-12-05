import { closeSync, existsSync, openSync, rmSync } from "node:fs";
import { DatabaseSync } from "node:sqlite";
import { StoreError, type StoredClientData, type StoredOrg, type StudioStore } from "@studio/core";

// One SQLite file (node:sqlite, built into Node 26). One writer: commits run as BEGIN IMMEDIATE transactions.
// Client rows carry client_id and are read and written only through client-scoped statements. Schema version 1.
// Complex records are stored as JSON bodies; see PLAN.md, "P0 persistence".
const SCHEMA_VERSION = "1";
const DDL = [
  "CREATE TABLE meta (key TEXT PRIMARY KEY, value TEXT NOT NULL)",
  "CREATE TABLE clients (id TEXT PRIMARY KEY, label TEXT NOT NULL, brand_guide TEXT NOT NULL, allowlist TEXT NOT NULL)",
  "CREATE TABLE members (id TEXT PRIMARY KEY, kind TEXT NOT NULL, name TEXT NOT NULL, active INTEGER NOT NULL, adapter_id TEXT, accountable_member_id TEXT)",
  "CREATE TABLE grants (member_id TEXT NOT NULL, capability TEXT NOT NULL, client_id TEXT NOT NULL, PRIMARY KEY (member_id, capability, client_id))",
  "CREATE TABLE pieces (client_id TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (client_id, id))",
  "CREATE TABLE revisions (client_id TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (client_id, id))",
  "CREATE TABLE findings (client_id TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (client_id, id))",
  "CREATE TABLE approvals (client_id TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (client_id, id))",
  "CREATE TABLE decisions (client_id TEXT NOT NULL, id TEXT NOT NULL, body TEXT NOT NULL, PRIMARY KEY (client_id, id))",
  "CREATE TABLE arabic_reviews (client_id TEXT NOT NULL, revision_id TEXT NOT NULL, PRIMARY KEY (client_id, revision_id))",
];
const CLIENT_TABLES = ["pieces", "revisions", "findings", "approvals", "decisions", "arabic_reviews"] as const;
// Expected v1 layout: table name -> columns in order. Opening refuses any store whose layout differs.
const V1_COLUMNS: Record<string, string[]> = {
  meta: ["key", "value"],
  clients: ["id", "label", "brand_guide", "allowlist"],
  members: ["id", "kind", "name", "active", "adapter_id", "accountable_member_id"],
  grants: ["member_id", "capability", "client_id"],
  pieces: ["client_id", "id", "body"],
  revisions: ["client_id", "id", "body"],
  findings: ["client_id", "id", "body"],
  approvals: ["client_id", "id", "body"],
  decisions: ["client_id", "id", "body"],
  arabic_reviews: ["client_id", "revision_id"],
};

type Row = Record<string, unknown>;
type Arg = string | number | null;

/**
 * Creates a new store file. Refuses an existing path and never overwrites.
 * The path is claimed with an exclusive create (wx), so two initializers cannot both proceed,
 * and only the file this call created is ever removed.
 */
export function initStudioStore(path: string): void {
  let fd: number;
  try {
    fd = openSync(path, "wx");
  } catch (e) {
    if ((e as NodeJS.ErrnoException).code === "EEXIST") throw new StoreError("exists");
    throw e;
  }
  closeSync(fd);
  const db = new DatabaseSync(path);
  try {
    db.exec("BEGIN IMMEDIATE");
    for (const stmt of DDL) db.exec(stmt);
    const meta = db.prepare("INSERT INTO meta (key, value) VALUES (?, ?)");
    meta.run("schema_version", SCHEMA_VERSION);
    meta.run("seeded", "0");
    meta.run("counter", "0");
    db.exec("COMMIT");
  } catch (e) {
    try { db.exec("ROLLBACK"); } catch { /* nothing to roll back */ }
    db.close();
    rmSync(path, { force: true }); // this call created the file, so it removes only its own partial store
    throw e;
  }
  db.close();
}

/** Opens an existing store. Never creates or modifies the file; refuses missing, malformed or incompatible stores. */
export function openStudioStore(path: string): StudioStore {
  if (!existsSync(path)) throw new StoreError("missing");
  let db: DatabaseSync;
  try { db = new DatabaseSync(path); } catch { throw new StoreError("corrupt"); }
  const q = (sql: string, ...args: Arg[]): Row[] => db.prepare(sql).all(...args) as Row[];
  const run = (sql: string, ...args: Arg[]): void => { db.prepare(sql).run(...args); };
  try {
    // Version first, so a newer layout is reported as incompatible rather than corrupt.
    const version = q("SELECT value FROM meta WHERE key = 'schema_version'")[0];
    if (!version) throw new StoreError("corrupt");
    if (version.value !== SCHEMA_VERSION) throw new StoreError("incompatible");
    for (const [table, columns] of Object.entries(V1_COLUMNS)) {
      const actual = q(`PRAGMA table_info(${table})`).map((r) => String(r.name));
      if (actual.join(",") !== columns.join(",")) throw new StoreError("corrupt");
    }
    const seeded = q("SELECT value FROM meta WHERE key = 'seeded'")[0];
    if (!seeded || (seeded.value !== "0" && seeded.value !== "1")) throw new StoreError("corrupt");
    const counter = q("SELECT value FROM meta WHERE key = 'counter'")[0];
    if (!counter || !/^\d+$/.test(String(counter.value))) throw new StoreError("corrupt");
    const clientCount = Number((q("SELECT COUNT(*) AS n FROM clients")[0] as Row).n);
    if (seeded.value === "1" && clientCount === 0) throw new StoreError("corrupt");
  } catch (e) {
    db.close();
    if (e instanceof StoreError) throw e;
    throw new StoreError("corrupt");
  }

  const body = (table: string, clientId: string): unknown[] =>
    q(`SELECT body FROM ${table} WHERE client_id = ? ORDER BY rowid`, clientId).map((r) => JSON.parse(String(r.body)));

  const store: StudioStore = {
    isSeeded: () => q("SELECT value FROM meta WHERE key = 'seeded'")[0]?.value === "1",
    clientIds: () => q("SELECT id FROM clients ORDER BY rowid").map((r) => String(r.id)),
    loadOrg: (): StoredOrg => ({
      members: q("SELECT id, kind, name, active, adapter_id, accountable_member_id FROM members ORDER BY rowid").map((r) => ({
        id: String(r.id), kind: r.kind as "human" | "agent", name: String(r.name), active: Number(r.active) === 1,
        ...(r.adapter_id !== null ? { adapterId: String(r.adapter_id) } : {}),
        ...(r.accountable_member_id !== null ? { accountableMemberId: String(r.accountable_member_id) } : {}),
      })),
      grants: q("SELECT member_id, capability, client_id FROM grants ORDER BY rowid").map((r) => ({
        memberId: String(r.member_id), capability: r.capability as never, clientId: String(r.client_id),
      })),
      counter: Number(q("SELECT value FROM meta WHERE key = 'counter'")[0]!.value),
      // Owner markers live in the existing meta table as owner:<memberId> rows, so the v1 layout is unchanged.
      owners: q("SELECT key FROM meta WHERE key LIKE 'owner:%' ORDER BY rowid").map((r) => String(r.key).slice("owner:".length)),
    }),
    loadClient: (clientId) => {
      const def = q("SELECT id, label, brand_guide, allowlist FROM clients WHERE id = ?", clientId)[0];
      if (!def) throw new StoreError("missing");
      return {
        def: { id: String(def.id), label: String(def.label), brandGuide: String(def.brand_guide), allowlist: JSON.parse(String(def.allowlist)) },
        pieces: body("pieces", clientId) as StoredClientData["pieces"],
        revisions: body("revisions", clientId) as StoredClientData["revisions"],
        findings: body("findings", clientId) as StoredClientData["findings"],
        approvals: body("approvals", clientId) as StoredClientData["approvals"],
        decisions: body("decisions", clientId) as StoredClientData["decisions"],
        arabicReviewed: q("SELECT revision_id FROM arabic_reviews WHERE client_id = ? ORDER BY rowid", clientId).map((r) => String(r.revision_id)),
      };
    },
    commit: (change) => {
      db.exec("BEGIN IMMEDIATE");
      try {
        db.exec("DELETE FROM members");
        db.exec("DELETE FROM grants");
        for (const m of change.org.members) run("INSERT INTO members VALUES (?, ?, ?, ?, ?, ?)", m.id, m.kind, m.name, m.active ? 1 : 0, m.adapterId ?? null, m.accountableMemberId ?? null);
        for (const g of change.org.grants) run("INSERT INTO grants VALUES (?, ?, ?)", g.memberId, g.capability, g.clientId);
        run("INSERT OR REPLACE INTO meta (key, value) VALUES ('counter', ?)", String(change.org.counter));
        db.exec("DELETE FROM meta WHERE key LIKE 'owner:%'");
        for (const id of change.org.owners ?? []) run("INSERT INTO meta (key, value) VALUES (?, '1')", `owner:${id}`);
        for (const c of change.clients) {
          const id = c.def.id;
          run("INSERT OR REPLACE INTO clients VALUES (?, ?, ?, ?)", id, c.def.label, c.def.brandGuide, JSON.stringify(c.def.allowlist));
          for (const t of CLIENT_TABLES) run(`DELETE FROM ${t} WHERE client_id = ?`, id);
          for (const p of c.pieces) run("INSERT INTO pieces VALUES (?, ?, ?)", id, p.id, JSON.stringify(p));
          for (const r of c.revisions) run("INSERT INTO revisions VALUES (?, ?, ?)", id, r.id, JSON.stringify(r));
          for (const f of c.findings) run("INSERT INTO findings VALUES (?, ?, ?)", id, f.id, JSON.stringify(f));
          for (const a of c.approvals) run("INSERT INTO approvals VALUES (?, ?, ?)", id, a.id, JSON.stringify(a));
          for (const d of c.decisions) run("INSERT INTO decisions VALUES (?, ?, ?)", id, d.id, JSON.stringify(d));
          for (const rid of c.arabicReviewed) run("INSERT INTO arabic_reviews VALUES (?, ?)", id, rid);
        }
        if (change.seeded) run("INSERT OR REPLACE INTO meta (key, value) VALUES ('seeded', '1')");
        db.exec("COMMIT");
      } catch (e) {
        try { db.exec("ROLLBACK"); } catch { /* keep the original error */ }
        throw e;
      }
    },
    close: () => db.close(),
  };
  return store;
}
