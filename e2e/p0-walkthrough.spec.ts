// Playwright acceptance for A9 and the P0 part of A30. Synthetic fixtures only. Each test starts its own loopback pilot on a
// fresh scratch store, and every request the browser makes must stay on that server.
// Run: pnpm exec playwright install chromium (once), then pnpm e2e.
import { test, expect, type Locator, type Page } from "@playwright/test";
import { createHash } from "node:crypto";
import { mkdtempSync, readFileSync, rmSync } from "node:fs";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { fileURLToPath } from "node:url";
import { initPilotStore, startPilot, type Persona, type PilotServer } from "../pilot/a9/app";

const repoRoot = fileURLToPath(new URL("..", import.meta.url));
const WEEK = "2027-01-04";
const VIEWPORTS = [{ name: "desktop", width: 1440, height: 900 }, { name: "handset", width: 390, height: 844 }];

let dir = "";
let db = "";
const servers: PilotServer[] = [];
let requested: string[] = [];

/** Origins of the pilots this test started. A closed one stays listed: its requests were legitimate when made. */
const pilotOrigins = new Set<string>();
/** True only for this test's own pilots and for URLs that never reach the network. Another local service is refused. */
const allowedRequest = (url: string) => /^(blob|data|about):/.test(url) || pilotOrigins.has(new URL(url).origin);

test.beforeEach(({ context }) => {
  dir = mkdtempSync(join(tmpdir(), "studio-e2e-"));
  db = join(dir, "pilot.db");
  initPilotStore(db, repoRoot);
  requested = [];
  pilotOrigins.clear();
  context.on("request", (r) => requested.push(r.url()));
});
test.afterEach(async () => {
  // Cleanup runs even when an assertion here fails.
  try {
    // No action in the UI may leave this test's pilot servers.
    expect(requested.filter((u) => !allowedRequest(u))).toEqual([]);
    expect(requested.some((u) => /access=|#(?:[a-f0-9]{64})/i.test(u))).toBe(false);
  } finally {
    try {
      const closed = await Promise.allSettled(servers.splice(0).map((s) => s.close()));
      // Soft, so a failed close is reported next to an assertion failure above instead of replacing it.
      expect.soft(closed.flatMap((r) => (r.status === "rejected" ? [String(r.reason)] : [])), "pilot server teardown").toEqual([]);
    } finally {
      rmSync(dir, { recursive: true, force: true });
    }
  }
});

test("the request allowlist accepts this test's pilot and refuses any other local service", async () => {
  const pilot = await serve("owner");
  expect([`${pilot.url}/api/week`, "data:text/plain,x", `blob:${pilot.url}/id`, "about:srcdoc"].every(allowedRequest)).toBe(true);
  const otherPort = Number(new URL(pilot.url).port) === 1 ? 2 : 1;
  expect([`http://127.0.0.1:${otherPort}/`, `http://localhost:${new URL(pilot.url).port}/`, "https://example.invalid/"].filter(allowedRequest)).toEqual([]);
});

/** In GitHub Actions, registers this run's access value for masking before any failure could print its link. */
function maskInActions(server: PilotServer): void {
  if (process.env.GITHUB_ACTIONS !== "true") return;
  const value = new URL(server.entryUrl).hash.slice(1);
  // If the link changes shape, fail here (without printing it) instead of masking nothing.
  if (!/^[0-9a-f]{64}$/.test(value)) throw new Error("pilot access link has no value to mask");
  // The leading newline keeps the workflow command at the start of a line, where the runner reads it.
  process.stdout.write(`\n::add-mask::${value}\n`);
}
async function serve(persona: Persona): Promise<PilotServer> {
  const s = await startPilot({ dbPath: db, repoRoot, persona, port: 0 });
  maskInActions(s);
  pilotOrigins.add(new URL(s.url).origin);
  servers.push(s);
  return s;
}
async function open(page: Page, server: PilotServer): Promise<void> {
  await page.goto(server.entryUrl);
  await expect(page).toHaveURL(`${server.url}/`);
  await expect(page.locator("#msg")).toContainText("Loaded ");
}
const status = (page: Page) => page.locator("#msg");
const finding = (page: Page, id: string) => page.locator(`#finding-${id}`);

async function says(page: Page, locator: Locator, text: string): Promise<void> {
  await locator.click();
  await expect(status(page)).toContainText(text);
}
async function reviewAndApprove(page: Page): Promise<void> {
  await says(page, page.locator("#arrev-LDG-03"), "Arabic reviewed for LDG-03");
  await says(page, page.locator("#approve-LDG-03"), "Approved LDG-03");
}
async function buildExport(page: Page): Promise<{ packHash: string; items: string[] }> {
  const reply = page.waitForResponse((r) => r.url().includes("/api/export"));
  await page.locator("#export").click();
  // The hash comes from this reply, so a repeat build cannot pass on the previous build's text.
  const packHash = (await (await reply).json()).hashes.packHash as string;
  await expect(status(page)).toContainText("Export built");
  await expect(page.locator("#export-out code")).toHaveText(packHash);
  return { packHash, items: await page.locator("#export-out li").allTextContents() };
}
async function download(page: Page): Promise<string> {
  const pending = page.waitForEvent("download");
  await page.locator("#export-download").click();
  return readFileSync(await (await pending).path(), "utf8");
}
const servedExportSha = (page: Page, client: string) =>
  page.evaluate(([c, w]) => fetch(`/api/export?client=${c}&week=${w}`).then((r) => r.json()).then((j) => j.hashes.indexHtml as string), [client, WEEK] as const);
const sha = (s: string) => createHash("sha256").update(s).digest("hex");

async function expectInsideViewport(page: Page): Promise<void> {
  const outside = await page.evaluate(() => [...document.querySelectorAll<HTMLElement>("main button, main select, main textarea, main input, main article")]
    .filter((e) => { const r = e.getBoundingClientRect(); return r.width > 0 && (r.left < -0.5 || r.right > document.documentElement.clientWidth + 0.5); })
    .map((e) => e.id || (e.textContent ?? "").slice(0, 30)));
  expect(outside).toEqual([]);
}

for (const viewport of VIEWPORTS) {
  test.describe(`A9 owner walk-through (${viewport.name})`, () => {
    test.use({ viewport: { width: viewport.width, height: viewport.height } });

    test("select Lodge + week 2027-01-04; inspect cited research; accept/reject/hold; draft; revise; approve; record WhatsApp decision; export; reopen and see it persisted", async ({ page }) => {
      let server = await serve("owner");
      await open(page, server);

      await page.locator("#client").selectOption("lodge");
      await expect(status(page)).toContainText("Loaded The Lodge (synthetic), week 2027-01-04");
      await expect(page.locator("#week")).toHaveValue(WEEK);
      await expect(page.locator("#weekhint")).toContainText("2027-01-04 to 2027-01-10");

      await expect(page.locator("#findings article")).toHaveCount(5);
      await expect(finding(page, "R-01")).toContainText("evidence: verified");
      await expect(finding(page, "R-01")).toContainText("Source:");
      await expect(finding(page, "R-01")).toContainText("Caveat:");
      await expect(finding(page, "R-03")).toContainText("evidence: stale");
      await says(page, page.getByRole("button", { name: "Accept finding R-01" }), "R-01 is now accepted");
      await says(page, page.getByRole("button", { name: "Hold finding R-04" }), "R-04 is now held");
      await says(page, page.getByRole("button", { name: "Reject finding R-05" }), "R-05 is now rejected");
      await expect(finding(page, "R-04")).toContainText("evidence: conflicting");

      await says(page, page.locator("#draft"), "Drafted 1 piece");
      await expect(page.locator("#en-LDG-03")).toHaveValue(/SYNTHETIC draft for LDG-03/);
      await expect(page.locator("#title-LDG-03")).toHaveValue("Coptic Christmas greeting");

      await page.locator("#en-LDG-03").fill("Synthetic reviewed line, warmer.");
      await says(page, page.locator("#save-LDG-03"), "Saved LDG-03");
      await expect(page.locator("#approve-LDG-03")).toBeDisabled();
      // Unsaved text on screen blocks review actions that are otherwise offered for the saved revision.
      await expect(page.locator("#submit-LDG-03")).toBeEnabled();
      await expect(page.locator("#arrev-LDG-03")).toBeEnabled();
      await page.locator("#en-LDG-03").fill("Synthetic unsaved line.");
      await expect(page.locator("#submit-LDG-03")).toBeDisabled();
      await expect(page.locator("#arrev-LDG-03")).toBeDisabled();
      await page.locator("#en-LDG-03").fill("Synthetic reviewed line, warmer.");
      await says(page, page.locator("#submit-LDG-03"), "Submitted LDG-03");
      await says(page, page.locator("#arrev-LDG-03"), "Arabic reviewed for LDG-03");
      await expect(page.locator("#approve-LDG-03")).toBeEnabled();
      await page.locator("#en-LDG-03").fill("Synthetic unsaved line.");
      await expect(page.locator("#approve-LDG-03")).toBeDisabled();
      await page.locator("#en-LDG-03").fill("Synthetic reviewed line, warmer.");
      await says(page, page.locator("#approve-LDG-03"), "Approved LDG-03");

      const note = page.locator("#decisions textarea").first();
      await note.fill("Synthetic client OK");
      await says(page, page.getByRole("button", { name: "Record WhatsApp decision (not sent)" }), "Nothing was sent");
      await expect(page.locator("#decisions .history li")).toContainText(["whatsapp · approved"]);
      await expect(page.locator("#card-LDG-03")).toContainText("Approved: this revision.");

      const first = await buildExport(page);
      expect(first.items.filter((t) => t.includes("· revision "))).toEqual([expect.stringMatching(/^LDG-03 · revision REV-\d+ · approved · client decision CD-\d+$/)]);
      expect(first.items.filter((t) => t.includes("skipped"))).toEqual(["LDG-02 skipped (blocked)", "LDG-04 skipped (blocked)"]);
      expect((await buildExport(page)).packHash).toBe(first.packHash);
      const file = await download(page);
      expect(sha(file)).toBe(await servedExportSha(page, "lodge"));
      expect(file).toContain("SYNTHETIC SAMPLE");
      expect(file).toContain("Synthetic reviewed line, warmer.");
      expect(file).not.toContain("Slow-cooked");

      // An edit after approval is a new revision, and it stays out of export until that revision is approved.
      await page.locator("#en-LDG-03").fill("Synthetic second revision.");
      await expect(page.locator("#card-LDG-03 .unsaved")).toBeVisible();
      // An unrelated action must not throw the typed text away.
      await says(page, page.getByRole("button", { name: "Accept finding R-02" }), "R-02 is now accepted");
      await expect(page.locator("#en-LDG-03")).toHaveValue("Synthetic second revision.");
      await says(page, page.locator("#save-LDG-03"), "Saved LDG-03");
      await expect(page.locator("#card-LDG-03")).toContainText("earlier revision");
      expect((await buildExport(page)).items).toContain("LDG-03 skipped (not_approved)");
      await reviewAndApprove(page);
      const second = await buildExport(page);
      expect(second.packHash).not.toBe(first.packHash);
      await expectInsideViewport(page);

      await server.close();
      server = await serve("owner");
      await open(page, server);
      await expect(page.locator("#card-LDG-03")).toContainText("Approved: this revision.");
      await expect(page.locator("#en-LDG-03")).toHaveValue("Synthetic second revision.");
      await expect(finding(page, "R-01")).toContainText("decision: accepted");
      await expect(page.locator("#decisions .history li")).toContainText(["Synthetic client OK"]);
      expect((await buildExport(page)).packHash).toBe(second.packHash);
    });

    test("a client change request reopens only the ticked field, and that field alone can be revised", async ({ page }) => {
      await open(page, await serve("owner"));
      await reviewAndApprove(page);
      const record = page.getByRole("button", { name: "Record WhatsApp decision (not sent)" });
      await page.getByLabel("Client outcome for LDG-03").selectOption("changes_requested");
      await says(page, record, "Choose at least one field");
      await expect(page.locator("#card-LDG-03")).toContainText("Approved: this revision.");

      // Unsaved text typed before the request must not survive in a field the request locks.
      const savedTitle = await page.locator("#title-LDG-03").inputValue();
      await page.locator("#title-LDG-03").fill("Synthetic unsaved title.");
      await page.getByLabel("Client outcome for LDG-03").selectOption("changes_requested");
      await page.locator("#decisions input[value=caption_en]").check();
      await says(page, record, "Nothing was sent");
      await expect(page.locator("#card-LDG-03")).toContainText("Client requested changes");
      await expect(page.locator("#title-LDG-03")).toHaveValue(savedTitle);
      await expect(page.locator("#card-LDG-03 .unsaved")).toBeHidden();
      await expect(page.locator("#title-LDG-03")).not.toBeEditable();
      await expect(page.locator("#ar-LDG-03")).not.toBeEditable();
      await page.locator("#en-LDG-03").fill("Synthetic shorter line.");
      await says(page, page.locator("#save-LDG-03"), "Saved LDG-03");
      expect((await buildExport(page)).items).toContain("LDG-03 skipped (not_approved)");
    });

    test("a slow export reply is dropped after the client is switched", async ({ page }) => {
      await open(page, await serve("owner"));
      let release = () => {};
      const held = new Promise<void>((resolve) => { release = resolve; });
      await page.route("**/api/export?client=lodge*", async (route) => { await held; await route.continue(); });
      const reply = page.waitForResponse((r) => r.url().includes("/api/export"));
      await page.locator("#export").click();
      await page.locator("#client").selectOption("friends");
      await expect(status(page)).toContainText("Loaded Friends Bar");
      release();
      await (await reply).finished();
      await page.evaluate(() => new Promise((r) => setTimeout(r, 100)));
      await expect(page.locator("#export-out")).toBeEmpty();
    });

    test("anonymous request for private local data is denied; fixtures are labelled SYNTHETIC", async ({ page, request }) => {
      const server = await serve("owner");
      for (const path of ["/", "/api/session", `/api/week?client=lodge&week=${WEEK}`, `/api/export?client=lodge&week=${WEEK}`]) {
        const res = await request.get(server.url + path);
        expect([path, res.status()]).toEqual([path, 401]);
        expect(await res.text()).not.toMatch(/Lodge|LDG-/);
      }
      expect((await page.goto(server.url))!.status()).toBe(401);

      await open(page, server);
      await expect(page.getByRole("note")).toContainText("SYNTHETIC");
      await expect(page.locator("#client option")).toHaveText(["The Lodge (synthetic)", "Friends Bar (synthetic)"]);
      await buildExport(page);
      expect(await download(page)).toContain("SYNTHETIC SAMPLE");
    });

    test("separate Friends isolation check: no Lodge text anywhere in UI, API responses or export", async ({ page }) => {
      const owner = await serve("owner");
      await open(page, owner);
      await reviewAndApprove(page);
      await says(page, page.getByRole("button", { name: "Record WhatsApp decision (not sent)" }), "Nothing was sent");
      await owner.close();

      const friends = await serve("friends");
      const bodies: Promise<string>[] = [];
      page.on("response", (r) => {
        if (r.url().startsWith(friends.url) && new URL(r.url()).pathname !== "/access" && ![204, 303, 304].includes(r.status())) {
          bodies.push(r.text());
        }
      });
      await open(page, friends);
      await expect(page.locator("#client option")).toHaveText(["Friends Bar (synthetic)"]);
      await expect(page.locator("#draft")).toBeDisabled();
      await buildExport(page);
      const file = await download(page);
      for (const text of [await page.content(), await page.locator("body").innerText(), file, ...(await Promise.all(bodies))]) {
        expect(text).not.toMatch(/Lodge|lodge|LDG-/);
      }
      const replies = await page.evaluate((w) => Promise.all(["week", "export"].flatMap((kind) => ["lodge", "nosuch"].map((c) =>
        fetch(`/api/${kind}?client=${c}&week=${w}`).then(async (r) => `${r.status} ${await r.text()}`)))), WEEK);
      expect(replies[0]).toBe(replies[1]);
      expect(replies[2]).toBe(replies[3]);
      expect(replies[0]).toMatch(/^404 /);
      expect(replies[2]).toMatch(/^404 /);
      await expectInsideViewport(page);
    });
  });
}

// Every keyboard stop on the way to the target must show a focus ring.
async function expectRing(page: Page): Promise<void> {
  const ring = await page.evaluate(() => {
    const el = document.activeElement as HTMLElement | null;
    if (!el || el === document.body) return null;
    const s = getComputedStyle(el);
    return { control: el.id || el.tagName, visible: el.matches(":focus-visible"), style: s.outlineStyle, width: parseFloat(s.outlineWidth) };
  });
  if (!ring) return;
  expect(ring, JSON.stringify(ring)).toMatchObject({ visible: true, style: "solid" });
  expect(ring.width).toBeGreaterThanOrEqual(2);
}
async function tabTo(page: Page, target: Locator): Promise<void> {
  for (let i = 0; i < 200; i++) {
    await page.keyboard.press("Tab");
    await expectRing(page);
    if (await target.evaluate((el) => el === document.activeElement)) return;
  }
  throw new Error(`Tab never reached ${target}`);
}
async function press(page: Page, target: Locator, key: "Enter" | "Space", text: string): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press(key);
  await expect(status(page)).toContainText(text);
}
/** After a reload the focus is on the control that was used, or on its card when that control is now disabled. */
async function expectFocusWithin(page: Page, selector: string): Promise<void> {
  await expect.poll(() => page.evaluate((s) => !!document.activeElement?.closest(s), selector)).toBe(true);
  await expectRing(page);
}
async function typeOver(page: Page, target: Locator, text: string): Promise<void> {
  await tabTo(page, target);
  await page.keyboard.press("ControlOrMeta+a");
  await page.keyboard.type(text);
}

/** WCAG contrast of every visible, enabled text-bearing element against its own background. */
const lowContrast = (page: Page) => page.evaluate(() => {
  const parse = (c: string) => (c.match(/[\d.]+/g) ?? []).map(Number);
  const lum = (c: number[]) => {
    const [r, g, b] = c.slice(0, 3).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; });
    return 0.2126 * r! + 0.7152 * g! + 0.0722 * b!;
  };
  const background = (el: Element | null): number[] => {
    for (; el; el = el.parentElement) { const c = parse(getComputedStyle(el).backgroundColor); if (c.length === 3 || c[3]! > 0) return c; }
    return [255, 255, 255];
  };
  return [...document.querySelectorAll<HTMLElement>(".banner, h1, h2, label, p, li, strong, bdi, code, .pill, button, select, textarea, input[type=text]")]
    .filter((e) => e.getClientRects().length > 0 && !(e as HTMLButtonElement).disabled)
    .map((e) => {
      const [a, b] = [lum(parse(getComputedStyle(e).color)), lum(background(e))].sort((x, y) => y - x);
      return { el: e.id || `${e.tagName}.${e.className}`, ratio: (a! + 0.05) / (b! + 0.05) };
    })
    .filter((r) => r.ratio < 4.5);
});

test.describe("A30 accessibility (P0 scope)", () => {
  for (const viewport of VIEWPORTS) {
    test.describe(viewport.name, () => {
      test.use({ viewport: { width: viewport.width, height: viewport.height } });

      test("the whole research-to-export path is operable by keyboard with visible focus, on both viewports", async ({ page }) => {
        await open(page, await serve("owner"));
        await press(page, page.locator("#load"), "Enter", "Loaded The Lodge");
        const accept = page.getByRole("button", { name: "Accept finding R-01" });
        await press(page, accept, "Enter", "R-01 is now accepted");
        await expect(accept).toBeFocused();
        await press(page, page.getByRole("button", { name: "Hold finding R-04" }), "Space", "R-04 is now held");
        await press(page, page.getByRole("button", { name: "Reject finding R-05" }), "Enter", "R-05 is now rejected");
        await press(page, page.locator("#draft"), "Enter", "Drafted 1 piece");
        await typeOver(page, page.locator("#en-LDG-03"), "Synthetic keyboard line.");
        await press(page, page.locator("#save-LDG-03"), "Enter", "Saved LDG-03");
        await expectFocusWithin(page, "#save-LDG-03");
        await press(page, page.locator("#submit-LDG-03"), "Enter", "Submitted LDG-03");
        await expectFocusWithin(page, "#card-LDG-03");
        await press(page, page.locator("#arrev-LDG-03"), "Enter", "Arabic reviewed for LDG-03");
        await expectFocusWithin(page, "#card-LDG-03");
        await press(page, page.locator("#approve-LDG-03"), "Space", "Approved LDG-03");
        await expectFocusWithin(page, "#card-LDG-03");
        await typeOver(page, page.locator("#decisions textarea").first(), "Synthetic keyboard OK");
        const record = page.getByRole("button", { name: "Record WhatsApp decision (not sent)" });
        await press(page, record, "Enter", "Nothing was sent");
        await expect(record).toBeFocused();
        await press(page, page.locator("#export"), "Enter", "Export built");
        await tabTo(page, page.locator("#export-preview-toggle"));
        await page.keyboard.press("Enter");
        await expect(page.locator("#export-preview")).toBeVisible();
        await page.keyboard.press("Escape");
        await expect(page.locator("#export-preview")).toBeHidden();
        await tabTo(page, page.locator("#export-download"));
        const pending = page.waitForEvent("download");
        await page.keyboard.press("Enter");
        expect(readFileSync(await (await pending).path(), "utf8")).toContain("Synthetic keyboard line.");
      });

      test("Arabic renders right-to-left with mixed Arabic/English text isolated; dates and export match the UI; light and dark parity", async ({ page, context }) => {
        const ar = "The Lodge بيقولكم كل سنة وانتم طيبين 2027";
        const en = "Merry Christmas from The Lodge. عيد سعيد";
        await open(page, await serve("owner"));
        await page.locator("#ar-LDG-03").fill(ar);
        await page.locator("#en-LDG-03").fill(en);
        await says(page, page.locator("#save-LDG-03"), "Saved LDG-03");
        await reviewAndApprove(page);

        const direction = (l: Locator) => l.evaluate((e) => getComputedStyle(e).direction);
        for (const [selector, lang, dirName, text] of [["#ar-LDG-03", "ar", "rtl", ar], ["#en-LDG-03", "en", "ltr", en]] as const) {
          const box = page.locator(selector);
          await expect(box).toHaveAttribute("lang", lang);
          expect(await direction(box)).toBe(dirName);
          const preview = page.locator(`#preview-LDG-03 p[lang=${lang}] bdi`);
          await expect(preview).toHaveText(text);
          expect(await direction(preview)).toBe(dirName);
        }

        await expect(page.locator("#card-LDG-03")).toContainText("2027-01-07");
        const built = await buildExport(page);
        const revision = built.items.find((t) => t.startsWith("LDG-03"))!.match(/revision (REV-\d+)/)![1]!;
        const artifact = await context.newPage();
        await artifact.setContent(await download(page));
        await expect(artifact).toHaveTitle(`lodge ${await page.locator("#week").inputValue()}`);
        await expect(artifact.locator("article[data-piece=LDG-03]")).toHaveAttribute("data-revision", revision);
        await expect(artifact.locator("article p[lang=ar] bdi")).toHaveText(ar);
        await expect(artifact.locator("article p[lang=en] bdi")).toHaveText(en);
        expect(await direction(artifact.locator("article p[lang=ar] bdi"))).toBe("rtl");
        expect(await direction(artifact.locator("article p[lang=en] bdi"))).toBe("ltr");
        await artifact.close();

        const seen: string[] = [];
        const paper: number[] = [];
        for (const colorScheme of ["light", "dark"] as const) {
          await page.emulateMedia({ colorScheme });
          expect(await lowContrast(page), `${colorScheme} contrast`).toEqual([]);
          seen.push(await page.locator("main").innerText());
          paper.push(await page.evaluate(() => Number(getComputedStyle(document.body).backgroundColor.match(/\d+/)![0])));
          await tabTo(page, page.locator("#load"));
          expect(await direction(page.locator("#ar-LDG-03"))).toBe("rtl");
        }
        expect(seen[1]).toBe(seen[0]);
        expect(paper[0]).toBeGreaterThan(200);
        expect(paper[1]).toBeLessThan(60);
        await expectInsideViewport(page);
      });
    });
  }
  test.fixme("rendered PDF export shows Arabic shaped correctly (visual snapshot)", async () => {});
});
