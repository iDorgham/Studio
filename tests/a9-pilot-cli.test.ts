import { describe, it, expect, beforeAll, afterAll } from "vitest";
import { lstatSync, mkdirSync, mkdtempSync, rmdirSync, rmSync, symlinkSync, unlinkSync, writeFileSync, type Stats } from "node:fs";
import { tmpdir } from "node:os";
import { basename, dirname, join, resolve } from "node:path";
import { pathToFileURL } from "node:url";
import { isEntryPoint, parseCli } from "../pilot/a9/main";

// A9 local pilot CLI: startup role safeguard (STUDIO-P0-EXPLICIT-STARTUP-PERSONA-01). Pure argument parsing only, with synthetic
// arguments. Nothing here opens a store, creates a file or starts a server. The serve role is never defaulted.
const CWD = resolve("synthetic-cwd");
const parse = (...args: string[]) => parseCli(args, CWD);

describe("A9 pilot CLI: serve always requires an explicit supported role", () => {
  it("serve without --persona is refused with usage that names the supported roles, and no role is chosen", () => {
    const plan = parse("serve", "--db", "pilot.db");
    expect(plan.kind).toBe("usage");
    if (plan.kind !== "usage") return;
    expect(plan.message).toMatch(/--persona owner\|friends/);
    expect(plan.message).toMatch(/no default role/);
  });

  it("a dangling --persona with no value is refused, not defaulted to owner", () => {
    expect(parse("serve", "--db", "pilot.db", "--persona").kind).toBe("usage");
  });

  it("a trailing --port with no value is refused, not treated as port 0", () => {
    expect(parse("serve", "--db", "pilot.db", "--persona", "owner", "--port").kind).toBe("usage");
  });

  it("a value flag whose value is missing or is another option is refused before any other check", () => {
    expect(parse("serve", "--db", "--persona", "owner").kind).toBe("usage");
    expect(parse("serve", "--db", "pilot.db", "--persona", "owner", "--port", "--persona").kind).toBe("usage");
    expect(parse("init", "--db", "pilot.db", "--repo-root", "--persona", "friends").kind).toBe("usage");
    expect(parse("init", "--db", "--repo-root", "repo").kind).toBe("usage");
  });

  it.each(["admin", "Owner", "FRIENDS", "", "owner friends", "--port"])("an unknown or malformed role (%j) is refused", (role) => {
    expect(parse("serve", "--db", "pilot.db", "--persona", role).kind).toBe("usage");
  });

  it("explicit owner and friends selections keep their existing behaviour", () => {
    expect(parse("serve", "--db", "pilot.db", "--persona", "owner")).toEqual({
      kind: "serve", dbPath: resolve(CWD, "pilot.db"), repoRoot: CWD, persona: "owner", port: 0,
    });
    expect(parse("serve", "--db", "pilot.db", "--persona", "friends", "--port", "4000")).toEqual({
      kind: "serve", dbPath: resolve(CWD, "pilot.db"), repoRoot: CWD, persona: "friends", port: 4000,
    });
  });

  it("an invalid port is still refused with usage", () => {
    expect(parse("serve", "--db", "pilot.db", "--persona", "owner", "--port", "70000").kind).toBe("usage");
    expect(parse("serve", "--db", "pilot.db", "--persona", "owner", "--port", "x").kind).toBe("usage");
  });
});

describe("A9 pilot CLI: other commands are unchanged", () => {
  it("init still needs --db and optionally takes --repo-root, and ignores --persona", () => {
    expect(parse("init", "--db", "pilot.db")).toEqual({ kind: "init", dbPath: resolve(CWD, "pilot.db"), repoRoot: CWD });
    expect(parse("init", "--db", "pilot.db", "--repo-root", "repo").kind).toBe("init");
    expect(parse("init", "--db", "pilot.db", "--persona", "friends")).toEqual({ kind: "init", dbPath: resolve(CWD, "pilot.db"), repoRoot: CWD });
  });

  it("a missing --db, an unknown command, or no command is refused with usage", () => {
    expect(parse("serve", "--persona", "owner").kind).toBe("usage");
    expect(parse("start", "--db", "pilot.db").kind).toBe("usage");
    expect(parse().kind).toBe("usage");
  });
});

// Entry detection compares real paths, so a folder linked to the build output still runs the CLI. Fixtures are created in
// beforeAll inside a uniquely named temporary folder. Teardown removes the link only (never its target), and then the folder
// this run created, and only after the link is confirmed gone.
const FIXTURE_PREFIX = "studio-a9-entry-";

/** Returns the stat of a path, or undefined only when the path does not exist. Any other error is rethrown, so teardown stops. */
function tryLstat(path: string): Stats | undefined {
  try {
    return lstatSync(path);
  } catch (error) {
    if (error instanceof Error && "code" in error && error.code === "ENOENT") return undefined;
    throw error;
  }
}

/** Removes a link and nothing else. A Windows junction is removed with rmdirSync; a POSIX directory symlink with unlinkSync. */
function removeLink(path: string): void {
  const stat = tryLstat(path);
  if (stat === undefined) return; // already absent
  if (!stat.isSymbolicLink()) throw new Error("fixture path is not a link; refusing to remove it");
  if (process.platform === "win32") rmdirSync(path);
  else unlinkSync(path);
}

/** Removes the temporary folder this run created, after checking it is a direct child of the temp directory with the fixture prefix. */
function removeFixtureRoot(path: string): void {
  if (resolve(dirname(path)) !== resolve(tmpdir()) || !basename(path).startsWith(FIXTURE_PREFIX)) {
    throw new Error("fixture root is not the expected temporary folder; refusing to remove it");
  }
  rmSync(path, { recursive: true, force: true });
}

describe("A9 pilot CLI: entry detection follows real paths, so a linked folder still runs the CLI", () => {
  let root = "";
  let link = "";
  let realMain = "";
  let moduleUrl = "";

  beforeAll(() => {
    root = mkdtempSync(join(tmpdir(), FIXTURE_PREFIX));
    const real = join(root, "real");
    link = join(root, "linked");
    realMain = join(real, "main.js");
    mkdirSync(real);
    writeFileSync(realMain, "// synthetic entry\n");
    symlinkSync(real, link, "junction");
    moduleUrl = pathToFileURL(realMain).href;
  });

  afterAll(() => {
    // If removing the link throws, the folder is left in place rather than traversed.
    if (link !== "") removeLink(link);
    if (root !== "") removeFixtureRoot(root);
  });

  it("the real path and a junction to it both count as the entry point", () => {
    expect(isEntryPoint(realMain, moduleUrl)).toBe(true);
    expect(isEntryPoint(join(link, "main.js"), moduleUrl)).toBe(true);
  });

  it("a different file, a missing argument, or a path that does not exist is not the entry point", () => {
    expect(isEntryPoint(join(root, "real", "other.js"), moduleUrl)).toBe(false);
    expect(isEntryPoint(undefined, moduleUrl)).toBe(false);
    expect(isEntryPoint(join(link, "missing.js"), moduleUrl)).toBe(false);
  });

  it("tryLstat returns undefined only for a missing path, and rethrows any other error", () => {
    expect(tryLstat(join(root, "absent-entry"))).toBeUndefined();
    // Node rejects a NUL byte before any file system call, with an error whose code is not ENOENT on every platform.
    expect(() => tryLstat(join(root, "bad\0name"))).toThrow();
  });
});
