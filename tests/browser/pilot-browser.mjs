// Repeatable local browser check for the A9 pilot (synthetic fixtures only).
//
// What it does: builds the repo into a scratch directory, creates a fresh synthetic store there, starts the pilot as
// separate loopback-only processes on ephemeral ports, and drives the installed Chrome over loopback DevTools.
// It checks the owner workflow (review before approval, decision, export), a restart in a different process with the same
// export hash, the Friends human's own scope, keyboard Tab order and focus visibility, and RTL/LTR direction, at desktop
// 1440x900 and handset 390x844. It does NOT download anything, call any provider, or touch real data. Chrome's own network use is not sandboxed; see tests/browser/README.md.
//
// Usage (from the repo root):
//   pnpm pilot:browser                    # run; output goes to a new folder under the OS temp directory
//   pnpm pilot:browser -- --out <dir>     # choose the scratch output folder (must be empty or new)
//   pnpm pilot:browser -- --selftest-fail # controlled failure: must exit non-zero (proves the assertions bite)
// Environment: STUDIO_CHROME = path to chrome.exe (default: the standard Windows Chrome install path).
import { spawn, spawnSync } from "node:child_process";
import { createServer } from "node:net";
import { mkdirSync, writeFileSync, existsSync, statSync, readFileSync, readdirSync } from "node:fs";
import { createHash } from "node:crypto";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";

const REPO = resolve(dirname(fileURLToPath(import.meta.url)), "..", "..");
const args = process.argv.slice(2);
const flag = (n) => args.includes(n);
const opt = (n) => { const i = args.indexOf(n); return i >= 0 ? args[i + 1] : undefined; };
const stamp = new Date().toISOString().replace(/[:.]/g, "-");
const OUT = resolve(opt("--out") ?? join(tmpdir(), `studio-pilot-browser-${stamp}`));
const SELFTEST = flag("--selftest-fail");
const CHROME = process.env.STUDIO_CHROME ?? "C:\\Program Files\\Google\\Chrome\\Application\\chrome.exe";
const WEEK = "2027-01-04";
const BUILD = join(OUT, "build");
const DB = join(OUT, "pilot.db");
const PROFILE = join(OUT, "chrome-profile");
const DESKTOP = { width: 1440, height: 900 };
const HANDSET = { width: 390, height: 844 };

const report = { startedAt: new Date().toISOString(), repo: REPO, out: OUT, selftest: SELFTEST, checks: [], keyboard: {}, pids: [], screenshots: [] };
const children = [];
// Windows does not stop child processes when this script exits, including on an uncaught error before the try block, so exit does.
process.on("exit", () => { for (const c of children) { try { c.kill(); } catch {} } });
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));
function check(name, ok, detail) {
  report.checks.push({ name, ok: !!ok, detail: detail === undefined ? undefined : detail });
  console.log(`${ok ? "PASS" : "FAIL"}  ${name}${detail === undefined ? "" : "  -> " + JSON.stringify(detail)}`);
  if (!ok) throw new Error(`assertion failed: ${name}`);
}
function freePort() {
  return new Promise((resolvePort, reject) => {
    const s = createServer();
    s.on("error", reject);
    s.listen(0, "127.0.0.1", () => { const p = s.address().port; s.close(() => resolvePort(p)); });
  });
}

// ---- 0. preconditions: no escalation, no download, scratch-only output ----
if (!existsSync(CHROME)) {
  console.error(`Chrome not found at ${CHROME}. Set STUDIO_CHROME to an installed Chrome.exe. Nothing is downloaded by this check.`);
  process.exit(2);
}
if (existsSync(OUT) && readdirSync(OUT).length > 0) { console.error(`refusing to reuse ${OUT}: the folder is not empty`); process.exit(2); }
mkdirSync(OUT, { recursive: true });

// ---- 1. build the repo into the scratch folder (typecheck-clean TypeScript emit; no network) ----
{
  const r = spawnSync("pnpm", ["exec", "tsc", "-p", "tsconfig.json", "--outDir", BUILD], { cwd: REPO, shell: true, encoding: "utf8" });
  if (r.status !== 0) { console.error(r.stdout, r.stderr); process.exit(2); }
  writeFileSync(join(BUILD, "package.json"), JSON.stringify({ type: "module" }));
  report.build = { status: r.status };
}
const HOOK = pathToFileURL(join(REPO, "pilot", "a9", "register.mjs")).href;
function runCli(argv) {
  const r = spawnSync(process.execPath, ["--import", HOOK, join(BUILD, "pilot", "a9", "main.js"), ...argv], {
    cwd: REPO, env: { ...process.env, STUDIO_BUILD_ROOT: BUILD }, encoding: "utf8",
  });
  if (r.status !== 0) throw new Error("pilot CLI failed: " + r.stderr);
  return r.stdout;
}
runCli(["init", "--db", DB, "--repo-root", REPO]);
check("fresh synthetic store initialized in scratch", existsSync(DB) && statSync(DB).size > 0);

// ---- 2. pilot processes (one at a time, loopback, ephemeral) ----
function startPilot(persona) {
  return new Promise((resolveStart, reject) => {
    const child = spawn(process.execPath, ["--import", HOOK, join(BUILD, "pilot", "a9", "main.js"), "serve", "--db", DB, "--persona", persona, "--port", "0"], {
      cwd: REPO, env: { ...process.env, STUDIO_BUILD_ROOT: BUILD, STUDIO_PILOT_ACCESS_FD: "3" }, windowsHide: true,
      stdio: ["ignore", "pipe", "pipe", "pipe"],
    });
    children.push(child);
    report.pids.push({ role: `pilot-${persona}`, pid: child.pid });
    let out = "";
    let entry = "";
    const maybeStarted = () => {
      const base = out.match(/listening at (http:\/\/127\.0\.0\.1:\d+)/);
      const link = entry.match(/(http:\/\/127\.0\.0\.1:\d+\/access#[a-f0-9]{64})/);
      if (base && link) {
        const token = link[1].split("#")[1];
        // The bare value counts too: it can be printed without any URL around it.
        if (out.includes(token) || out.includes("/access#") || out.includes("access=")) { reject(new Error("pilot wrote an access token to stdout")); return; }
        resolveStart({ url: base[1], entry: link[1], child });
      }
    };
    child.stdout.on("data", (d) => {
      out += d.toString();
      maybeStarted();
    });
    child.stdio[3].on("data", (d) => { entry += d.toString(); maybeStarted(); });
    child.stderr.on("data", () => {});
    child.on("exit", (code) => reject(new Error(`pilot ${persona} exited ${code}`)));
    setTimeout(() => reject(new Error("pilot did not start")), 15000);
  });
}
// On Windows a killed child reports signalCode (not exitCode), so liveness is checked by pid instead.
const alive = (pid) => { try { process.kill(pid, 0); return true; } catch { return false; } };
async function stopPilot(p) {
  const pid = p.child.pid;
  p.child.kill();
  for (let i = 0; i < 60 && alive(pid); i++) await sleep(100);
  check(`pilot process ${pid} stopped`, !alive(pid));
}

// ---- 3. Chrome over loopback DevTools, scratch profile ----
// Chrome is started inside the guarded try block below, so a startup failure still reaches the finally block and writes report.json.
// Only the children this script spawned are stopped; nothing is killed by name.
let chrome = null;
let ws = null;
let seq = 0;
const pending = new Map();
const events = []; // CDP notifications (no id): used to prove the download sent no request to the server
const cdp = (method, params = {}) => new Promise((res, rej) => {
  const id = ++seq;
  pending.set(id, (m) => (m.error ? rej(new Error(method + ": " + m.error.message)) : res(m.result)));
  ws.send(JSON.stringify({ id, method, params }));
});
const ev = async (expr) => {
  const r = await cdp("Runtime.evaluate", { expression: expr, awaitPromise: true, returnByValue: true });
  if (r.exceptionDetails) throw new Error("page script error: " + (r.exceptionDetails.exception?.description ?? r.exceptionDetails.text));
  return r.result.value;
};
async function waitFor(expr, ms = 15000) {
  const t = Date.now();
  while (Date.now() - t < ms) { if (await ev(`!!(${expr})`)) return; await sleep(120); }
  throw new Error("timed out waiting for " + expr);
}
async function viewport(url, vp) {
  await cdp("Emulation.setDeviceMetricsOverride", { width: vp.width, height: vp.height, deviceScaleFactor: 1, mobile: vp.width < 600 });
  await cdp("Page.navigate", { url });
  await waitFor(`document.querySelector('#msg') && document.readyState === 'complete'`);
}
// Enter and Space activate buttons only when the key-down carries its text (the character the keypress would produce).
const KEY_TEXT = { Enter: "\r", " ": " " };
async function key(k, code, vk, modifiers = 0) {
  const text = KEY_TEXT[k];
  await cdp("Input.dispatchKeyEvent", { type: "keyDown", key: k, code, windowsVirtualKeyCode: vk, modifiers, ...(text ? { text } : {}) });
  await cdp("Input.dispatchKeyEvent", { type: "keyUp", key: k, code, windowsVirtualKeyCode: vk, modifiers });
}
const enter = () => key("Enter", "Enter", 13);
const space = () => key(" ", "Space", 32);
const tab = () => key("Tab", "Tab", 9);
async function focusAndActivate(selectorExpr, activate) {
  await ev(`(() => { const el = ${selectorExpr}; if (!el) throw new Error('missing control: ' + ${JSON.stringify(selectorExpr)}); el.focus(); return true; })()`);
  await activate();
}
async function shot(name) {
  const r = await cdp("Page.captureScreenshot", { format: "png", captureBeyondViewport: true });
  const p = join(OUT, name);
  writeFileSync(p, Buffer.from(r.data, "base64"));
  report.screenshots.push(name);
  check(`screenshot written: ${name}`, statSync(p).size > 1000);
}
const msgText = () => ev(`document.getElementById('msg').textContent`);
const activeInfo = () => ev(`(() => { const el = document.activeElement; return { id: el.id, tag: el.tagName, text: (el.textContent || '').trim().slice(0, 60), expanded: el.getAttribute('aria-expanded') }; })()`);
const shiftTab = () => key("Tab", "Tab", 9, 8); // Shift modifier = 8 in CDP
async function waitForFile(path, ms = 15000) {
  const t = Date.now();
  while (Date.now() - t < ms) { if (existsSync(path) && statSync(path).size > 0) return; await sleep(150); }
  throw new Error("download did not arrive: " + path);
}
// Keyboard-only export path: Build export (already focused) -> preview toggle -> download -> Escape closes and restores focus.
// Downloads go to a scratch folder; the bytes are compared with the server's export for the same state.
async function exportKeyboard(label, dir, client) {
  mkdirSync(dir, { recursive: true });
  const expectedSha = await ev(`fetch('/api/export?client=${client}&week=${WEEK}').then(r => r.json()).then(j => j.hashes.indexHtml)`);
  await ev(`document.getElementById('export').focus(), true`);
  await tab();
  let a = await activeInfo();
  check(`${label}: Tab from Build export reaches the preview toggle (collapsed)`, a.id === "export-preview-toggle" && a.expanded === "false", a);
  await enter();
  const open = await ev(`(() => { const t = document.getElementById('export-preview-toggle'); const r = document.getElementById('export-preview'); const f = r.querySelector('iframe'); return { expanded: t.getAttribute('aria-expanded'), visible: !r.hidden, sandbox: f ? f.getAttribute('sandbox') : null, label: t.textContent.trim() }; })()`);
  check(`${label}: Enter opens the preview; the frame stays sandboxed with no permissions`, open.expanded === "true" && open.visible && open.sandbox === "", open);
  await tab();
  a = await activeInfo();
  check(`${label}: Tab moves to the local download control`, a.id === "export-download", a);
  await cdp("Page.setDownloadBehavior", { behavior: "allow", downloadPath: dir });
  const mark = events.length;
  await enter();
  const name = `studio-export-${client}-${WEEK}.html`;
  const file = join(dir, name);
  await waitForFile(file);
  const bytes = readFileSync(file);
  const text = bytes.toString("utf8");
  const sha = createHash("sha256").update(bytes).digest("hex");
  check(`${label}: downloaded bytes equal the server's export for this state`, sha === expectedSha, { file: name, sha });
  const posts = events.slice(mark).filter((e) => e.method === "Network.requestWillBeSent" && e.params.request.method !== "GET");
  check(`${label}: the download sent no request to the server`, posts.length === 0, posts.map((p) => p.params.request.method + " " + p.params.request.url));
  if (client === "lodge") {
    check(`${label}: download holds the approved reviewed English text`, text.includes("Synthetic reviewed line, warmer."));
    check(`${label}: download holds no unapproved draft text`, !text.includes("SYNTHETIC draft for LDG-03"));
    check(`${label}: download holds no blocked piece caption`, !text.includes("Slow-cooked"));
  } else {
    check(`${label}: Friends download holds no Lodge content`, !/LDG-|The Lodge/.test(text));
  }
  await shiftTab();
  a = await activeInfo();
  check(`${label}: Shift+Tab returns to the preview toggle`, a.id === "export-preview-toggle", a);
  await key("Escape", "Escape", 27);
  const closed = await ev(`(() => { const t = document.getElementById('export-preview-toggle'); return { expanded: t.getAttribute('aria-expanded'), hidden: document.getElementById('export-preview').hidden, focused: document.activeElement === t }; })()`);
  check(`${label}: Escape closes the preview and focus stays on the toggle`, closed.expanded === "false" && closed.hidden && closed.focused, closed);
  await enter();
  check(`${label}: the toggle reopens with Enter`, (await ev(`document.getElementById('export-preview-toggle').getAttribute('aria-expanded')`)) === "true");
  await key("Escape", "Escape", 27);
  await tab(); // from the toggle to the download control, then out of the export section
  await tab();
  // Tab past the last control either leaves the document (body) or wraps to an earlier control. Both mean no control follows the
  // download button in DOM order; headless Chrome differs between the two per viewport, so accept either and say which happened.
  const after = await ev(`(() => { const list = ${focusableList}; const dl = document.getElementById('export-download'); const a = document.activeElement; const at = list.indexOf(a);
    return { leftDocument: a === document.body || a === document.documentElement, wrappedToEarlier: at >= 0 && at < list.indexOf(dl), id: a.id, text: (a.textContent || '').trim().slice(0, 40) }; })()`);
  check(`${label}: after the download control, Tab goes past the last export control (no further in-page control)`, after.leftDocument || after.wrappedToEarlier, after);
  return { sha, name };
}
const byText = (container, label) => `[...${container}.querySelectorAll('button')].find(b => b.textContent.trim() === ${JSON.stringify(label)})`;
const lodgeCard = `[...document.querySelectorAll('#pieces article.card')].find(a => a.textContent.includes('LDG-03'))`;
// Enumerated controls: links, buttons, selects, textareas and inputs. The export preview <iframe> is deliberately NOT enumerated:
// in headless Chrome, Tab from the export button leaves the document instead of entering the frame (reported below).
const focusableList = `[...document.querySelectorAll('a[href], button, select, textarea, input')].filter(e => !e.disabled && e.type !== 'hidden')`;

// Tab coverage: every enabled control in DOM order must receive keyboard focus, with a visible focus ring.
async function tabCoverage(label) {
  const expected = await ev(`(() => { window.__expect = ${focusableList}; return window.__expect.length; })()`);
  // Start from the first enabled control (focused by script), then Tab through the rest with real key events. This avoids
  // Chrome's sequential-focus starting point, which an earlier iframe can leave behind.
  const probe = `(() => { const el = document.activeElement; const idx = window.__expect.indexOf(el); return { idx, tag: el.tagName + (el.id ? '#' + el.id : ''), visible: el.matches(':focus-visible'), outline: parseFloat(getComputedStyle(el).outlineWidth) || 0 }; })()`;
  const describe = `(i) => { const e = window.__expect[i]; return e ? (e.tagName + (e.id ? '#' + e.id : '') + (e.getAttribute('aria-label') ? '[' + e.getAttribute('aria-label') + ']' : '') + ' ' + (e.textContent || '').trim().slice(0, 24)) : null; }`;
  const seen = [];
  await ev(`(() => { window.__expect[0].focus(); return true; })()`);
  seen.push(await ev(probe));
  for (let i = 1; i < expected; i++) {
    await tab();
    seen.push(await ev(probe));
  }
  const inOrder = seen.every((r, i) => r.idx === i);
  // Position 0 is focused by script (not a key press), so only its outline is required; keyboard-reached stops must also match :focus-visible.
  const allVisible = seen.every((r, i) => r.outline > 0 && (i === 0 || r.visible));
  // First divergence, reported with the expected control and the one actually focused.
  const first = seen.findIndex((r, i) => r.idx !== i);
  const divergence = first < 0 ? null : { position: first, focusedActually: seen[first].tag, expectedControl: await ev(`(${describe})(${first})`) };
  report.keyboard[label] = { enabledControls: expected, reachedInDomOrder: inOrder, allFocusVisible: allVisible, divergence };
  check(`${label}: Tab reaches all ${expected} enabled controls in DOM order`, inOrder, divergence ?? { reached: expected });
  const noRing = seen.map((r, i) => ({ i, tag: r.tag, visible: r.visible, outline: r.outline })).filter((r) => !r.visible || r.outline <= 0);
  check(`${label}: every focused control shows a visible focus ring`, allVisible, noRing.length ? noRing.slice(0, 5) : undefined);
}

const FINAL = { pack1: null, pack2: null };
try {
  // ---- Chrome startup: inside the guarded block, so every failure below is recorded in report.json ----
  const chromePort = await freePort();
  chrome = spawn(CHROME, [
    "--headless=new", "--disable-gpu", "--no-first-run", "--no-default-browser-check", "--disable-background-networking",
    "--disable-sync", "--disable-extensions", "--mute-audio", `--user-data-dir=${PROFILE}`,
    "--remote-debugging-address=127.0.0.1", `--remote-debugging-port=${chromePort}`, "about:blank",
  ], { windowsHide: true, stdio: "ignore" });
  chrome.on("error", () => {}); // a spawn failure surfaces as the failed version check below, not as an uncaught error
  children.push(chrome);
  report.pids.push({ role: "chrome", pid: chrome.pid });
  let version;
  for (let i = 0; i < 80 && !version; i++) {
    try { version = await (await fetch(`http://127.0.0.1:${chromePort}/json/version`)).json(); } catch { await sleep(250); }
  }
  check("installed Chrome answers on loopback DevTools", !!version, version?.Browser);
  report.browser = version?.Browser;
  const target = await (await fetch(`http://127.0.0.1:${chromePort}/json/new?about:blank`, { method: "PUT" })).json();
  ws = new WebSocket(target.webSocketDebuggerUrl);
  await new Promise((res, rej) => { ws.onopen = res; ws.onerror = rej; });
  ws.onmessage = (frame) => { const m = JSON.parse(frame.data); if (m.id && pending.has(m.id)) { pending.get(m.id)(m); pending.delete(m.id); } else if (!m.id) events.push(m); };
  await cdp("Page.enable");
  await cdp("Runtime.enable");
  await cdp("Network.enable");

  // ================= owner, desktop 1440 =================
  let owner = await startPilot("owner");
  await viewport(owner.entry, DESKTOP);
  await waitFor(`document.querySelector('[aria-label="Accept finding R-01"]')`);
  check("owner persona is the owner view", (await ev(`document.getElementById('persona').textContent`)).startsWith("Owner view"));
  await tabCoverage("owner-desktop-1440");

  await focusAndActivate(`document.querySelector('[aria-label="Accept finding R-01"]')`, enter);
  await sleep(900); { const m = await msgText(); check("keyboard Enter accepts R-01", m.includes("R-01 is now accepted"), m); }
  await focusAndActivate(`document.querySelector('[aria-label="Hold finding R-04"]')`, space);
  await sleep(600); check("keyboard Space holds R-04", (await msgText()).includes("R-04 is now held"));
  await focusAndActivate(`document.querySelector('[aria-label="Reject finding R-05"]')`, enter);
  await sleep(600); check("keyboard Enter rejects R-05", (await msgText()).includes("R-05 is now rejected"));
  await focusAndActivate(`document.getElementById('draft')`, enter);
  await sleep(700); check("keyboard Enter drafts the week (fake provider)", (await msgText()).includes("Drafted 1 piece"));

  // Text entry by keyboard: select the caption, then type replacement text through the input pipeline.
  await ev(`(() => { const ta = ${lodgeCard}.querySelector('textarea'); ta.focus(); ta.select(); return true; })()`);
  await cdp("Input.insertText", { text: "Synthetic reviewed line, warmer." });
  await ev(`(() => { ${byText(lodgeCard, "Save revision")}.focus(); return true; })()`);
  await enter(); await sleep(700);
  check("keyboard save creates a new revision", (await msgText()).includes("as revision REV-"));

  check("approve is disabled before the owner reviews the exact revision", await ev(`${byText(lodgeCard, "Approve this revision")}.disabled === true`));
  check("the card explains that Arabic review is required first", (await ev(`${lodgeCard}.querySelector('p.meta').textContent`)).includes("needs the owner's review"));
  await focusAndActivate(byText(lodgeCard, "Mark Arabic reviewed"), enter);
  await sleep(700); check("owner records Arabic review on the exact revision", (await msgText()).includes("Arabic reviewed for LDG-03"));
  check("approve becomes enabled after the owner's review", await ev(`${byText(lodgeCard, "Approve this revision")}.disabled === false`));
  await focusAndActivate(byText(lodgeCard, "Approve this revision"), enter);
  await sleep(700); check("owner approves the reviewed revision", (await msgText()).includes("Approved LDG-03"));
  // The approval status names the exact revision that was approved (pilot/a9/page.ts: "Approved <piece> at revision <id>.").
  const approvedRevision = ((await msgText()).match(/Approved LDG-03 at revision (REV-\d+)/) || [])[1] ?? null;
  check("the approval message names one approved revision id", approvedRevision !== null, approvedRevision);

  await ev(`(() => { const d = document.querySelector('#decisions article.card'); d.querySelector('select').focus(); d.querySelector('textarea').value = 'Synthetic client OK'; return true; })()`);
  await focusAndActivate(`[...document.querySelector('#decisions article.card').querySelectorAll('button')].find(b => b.textContent.includes('Record WhatsApp'))`, enter);
  await sleep(700); check("client decision recorded locally, nothing sent", (await msgText()).includes("Nothing was sent"));

  await focusAndActivate(`document.getElementById('export')`, enter);
  await waitFor(`document.querySelector('#export-out code')`);
  FINAL.pack1 = await ev(`document.querySelector('#export-out code').textContent`);
  // Export list format (pilot/a9/page.ts): an exported revision reads "PIECE · revision REV-n · status · client decision …";
  // a skipped piece reads "PIECE skipped (reason)". Only the first form is an exported item.
  const exportItems = await ev(`[...document.querySelectorAll('#export-out li')].map(l => l.textContent)`);
  const EXPORTED_ITEM = /^(LDG-\d+) · revision (REV-\d+) · (\S+) · client decision /;
  const SKIPPED_ITEM = /^(LDG-\d+) skipped \(([a-z_]+)\)$/;
  const exported = exportItems.map((t) => t.match(EXPORTED_ITEM)).filter(Boolean);
  const skipped = exportItems.map((t) => t.match(SKIPPED_ITEM)).filter(Boolean);
  const unparsed = exportItems.filter((t) => !EXPORTED_ITEM.test(t) && !SKIPPED_ITEM.test(t));
  check("export lists exactly one exported item, the approved Arabic revision", exported.length === 1 && exported[0][1] === "LDG-03" && exported[0][2] === approvedRevision && exported[0][3] === "approved" && unparsed.length === 0,
    { exportedItems: exported.map((m) => m[0]), approvedRevision, unparsed });
  check("skipped pieces are listed separately and are not exports", skipped.map((m) => m[1]).join(",") === "LDG-02,LDG-04" && skipped.every((m) => m[2] === "blocked"),
    { skippedItems: skipped.map((m) => m[0]) });
  const desk = await exportKeyboard("owner-desktop-1440", join(OUT, "downloads", "owner-desktop-1440"), "lodge");
  FINAL.desktopSha = desk.sha;
  check("desktop has no horizontal overflow", !(await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`)));
  const dirs = await ev(`(() => { const a = document.getElementById('ar-LDG-03'); const e = document.getElementById('en-LDG-03'); return { ar: [a.dir, a.lang, getComputedStyle(a).direction], en: [e.dir, e.lang, getComputedStyle(e).direction] }; })()`);
  check("Arabic caption is rtl/ar and English is ltr/en at desktop", JSON.stringify(dirs.ar) === '["rtl","ar","rtl"]' && JSON.stringify(dirs.en) === '["ltr","en","ltr"]', dirs);
  await shot("owner-desktop-1440.png");
  // Normal client switch with the existing client control: Lodge -> Friends Bar. The visible week must become Friends.
  check("before the switch the owner view is on Lodge", (await ev(`document.getElementById('client').value`)) === "lodge");
  await ev(`(() => { const s = document.getElementById('client'); s.value = 'friends'; s.dispatchEvent(new Event('change')); return true; })()`);
  await waitFor(`document.getElementById('msg').textContent.includes('Loaded Friends Bar')`);
  const switched = await ev(`({ msg: document.getElementById('msg').textContent, cardCount: document.querySelectorAll('#pieces article.card').length, lodgeItemVisible: /LDG-|Lodge/.test(document.getElementById('pieces').textContent), exportCleared: document.getElementById('export-out').textContent === '' })`);
  check("after the switch the visible week is Friends Bar, with no Lodge item and the export cleared", switched.msg.includes("Loaded Friends Bar") && switched.cardCount > 0 && !switched.lodgeItemVisible && switched.exportCleared, switched);
  await stopPilot(owner);

  // ================= restart: a different process, handset 390 =================
  owner = await startPilot("owner");
  check("restart uses a different process", owner.child.pid !== report.pids.find((p) => p.role === "pilot-owner").pid);
  await viewport(owner.entry, HANDSET);
  await waitFor(`document.querySelector('#pieces article.card')`);
  await sleep(300);
  await focusAndActivate(`document.getElementById('export')`, enter);
  await waitFor(`document.querySelector('#export-out code')`);
  await sleep(200);
  FINAL.pack2 = await ev(`document.querySelector('#export-out code').textContent`);
  const expectedPack = SELFTEST ? "0".repeat(64) : FINAL.pack1;
  check("export hash after restart equals the hash before restart", FINAL.pack2 === expectedPack, { before: FINAL.pack1, after: FINAL.pack2 });
  const hand = await exportKeyboard("owner-handset-390", join(OUT, "downloads", "owner-handset-390"), "lodge");
  check("download after restart is byte-identical to the download before restart", hand.sha === FINAL.desktopSha, { before: FINAL.desktopSha, after: hand.sha });
  check("approval and decision survive the restart", (await ev(`[...document.querySelectorAll('#pieces article.card')].find(a => a.textContent.includes('LDG-03')).querySelector('p.meta').textContent`)).includes("Approved: this revision"));
  check("handset 390 has no horizontal overflow", !(await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`)));
  await tabCoverage("owner-handset-390");
  const hdirs = await ev(`(() => { const a = document.getElementById('ar-LDG-03'); const e = document.getElementById('en-LDG-03'); return { ar: [a.dir, a.lang, getComputedStyle(a).direction], en: [e.dir, e.lang, getComputedStyle(e).direction] }; })()`);
  check("Arabic caption is rtl/ar and English is ltr/en at handset", JSON.stringify(hdirs.ar) === '["rtl","ar","rtl"]' && JSON.stringify(hdirs.en) === '["ltr","en","ltr"]', hdirs);
  await shot("owner-handset-390.png");

  // ---- STU-001 checks: run last on the owner store, because they create new revisions ----
  const said = (text) => waitFor(`document.getElementById('msg').textContent.includes(${JSON.stringify(text)})`);
  const byId = (id) => `document.getElementById('${id}')`;
  const record = `[...document.querySelectorAll('#decisions button')].find(b => b.textContent.includes('Record WhatsApp'))`;
  check("an anonymous request is refused", (await fetch(`${owner.url}/api/week?client=lodge&week=${WEEK}`)).status === 401);
  check("the client decision is listed after the restart", (await ev(`document.querySelector('#decisions .history li').textContent`)).includes("Synthetic client OK"));
  const AR = "The Lodge بيقولكم كل سنة وانتم طيبين";
  await ev(`(() => { const t = ${byId("ar-LDG-03")}; t.value = ${JSON.stringify(AR)}; t.dispatchEvent(new Event('input')); return true; })()`);
  await focusAndActivate(`document.querySelector('[aria-label="Accept finding R-02"]')`, enter);
  await said("R-02 is now accepted");
  check("focus returns to the used control after the reload", (await ev(`document.activeElement.getAttribute('aria-label')`)) === "Accept finding R-02");
  check("typed text survives an unrelated action", (await ev(`${byId("ar-LDG-03")}.value`)) === AR);
  await focusAndActivate(byId("save-LDG-03"), enter);
  await said("Saved LDG-03");
  check("Arabic that starts with a Latin name stays right-to-left", (await ev(`getComputedStyle(document.querySelector('#preview-LDG-03 p[lang=ar] bdi')).direction`)) === "rtl");
  await focusAndActivate(byId("arrev-LDG-03"), enter);
  await said("Arabic reviewed for LDG-03");
  const ring = await ev(`(() => { const e = document.activeElement; const s = getComputedStyle(e); return { id: e.id, visible: e.matches(':focus-visible'), style: s.outlineStyle, width: parseFloat(s.outlineWidth) }; })()`);
  check("a now-disabled control hands focus to its card, with a ring", ring.id === "card-LDG-03" && ring.visible && ring.style === "solid" && ring.width >= 2, ring);
  // The guard is only proven from a state where these buttons are enabled.
  const offered = `[!${byId("submit-LDG-03")}.disabled, !${byId("approve-LDG-03")}.disabled, ${"document.querySelector('#card-LDG-03 .unsaved')"}.hidden].join()`;
  const typeEnglish = (value) => ev(`(() => { const t = ${byId("en-LDG-03")}; t.value = ${JSON.stringify(value)}; t.dispatchEvent(new Event('input')); return true; })()`);
  const savedEnglish = await ev(`${byId("en-LDG-03")}.value`);
  check("submit and approval are offered for the saved revision", (await ev(offered)) === "true,true,true");
  await typeEnglish("Synthetic unsaved line.");
  check("unsaved edits disable submit and approval", (await ev(offered)) === "false,false,false");
  await typeEnglish(savedEnglish);
  check("putting the saved text back enables them again", (await ev(offered)) === "true,true,true");
  await focusAndActivate(byId("approve-LDG-03"), enter);
  await said("Approved LDG-03");
  await ev(`(() => { document.querySelector('#decisions select').value = 'changes_requested'; return true; })()`);
  await focusAndActivate(record, enter);
  await said("Choose at least one field");
  check("a change request with no field is refused and the approval stays", (await ev(`${byId("card-LDG-03")}.textContent`)).includes("Approved: this revision."));
  await ev(`(() => { document.querySelector('#decisions select').value = 'changes_requested'; document.querySelector('#decisions input[value=caption_en]').checked = true; return true; })()`);
  await focusAndActivate(record, enter);
  await waitFor(`${byId("card-LDG-03")}.textContent.includes('Client requested changes')`);
  check("only the reopened field is editable", await ev(`${byId("title-LDG-03")}.readOnly && ${byId("ar-LDG-03")}.readOnly && !${byId("en-LDG-03")}.readOnly`));
  await ev(`(() => { const t = ${byId("en-LDG-03")}; t.value = 'Synthetic shorter line.'; t.dispatchEvent(new Event('input')); return true; })()`);
  await focusAndActivate(byId("save-LDG-03"), enter);
  await said("Saved LDG-03");
  // WCAG contrast of every visible, enabled text element against its own background, in both colour schemes.
  const lowContrast = `(() => {
    const parse = (c) => (c.match(/[\\d.]+/g) || []).map(Number);
    const lum = (c) => { const [r, g, b] = c.slice(0, 3).map((v) => { const x = v / 255; return x <= 0.03928 ? x / 12.92 : ((x + 0.055) / 1.055) ** 2.4; }); return 0.2126 * r + 0.7152 * g + 0.0722 * b; };
    const bg = (el) => { for (; el; el = el.parentElement) { const c = parse(getComputedStyle(el).backgroundColor); if (c.length === 3 || c[3] > 0) return c; } return [255, 255, 255]; };
    return [...document.querySelectorAll('.banner, h1, h2, label, p, li, strong, bdi, code, .pill, button, select, textarea, input[type=text]')]
      .filter((e) => e.getClientRects().length > 0 && !e.disabled)
      .map((e) => { const [a, b] = [lum(parse(getComputedStyle(e).color)), lum(bg(e))].sort((x, y) => y - x); return { el: e.id || e.tagName + '.' + e.className, ratio: (a + 0.05) / (b + 0.05) }; })
      .filter((r) => r.ratio < 4.5);
  })()`;
  for (const scheme of ["light", "dark"]) {
    await cdp("Emulation.setEmulatedMedia", { features: [{ name: "prefers-color-scheme", value: scheme }] });
    const low = await ev(lowContrast);
    check(`${scheme}: no text below 4.5:1 contrast`, low.length === 0, low.slice(0, 5));
    await shot(`owner-handset-390-${scheme}.png`);
  }
  await cdp("Emulation.setEmulatedMedia", { features: [] });
  await stopPilot(owner);

  // ================= Friends human: separate process, desktop and handset =================
  const friends = await startPilot("friends");
  await viewport(friends.entry, DESKTOP);
  await waitFor(`document.getElementById('persona').textContent.indexOf('Friends') >= 0`);
  check("Friends persona is read-only and shows only Friends Bar", (await ev(`[...document.querySelectorAll('#client option')].map(o => o.textContent).join('|')`)) === "Friends Bar (synthetic)");
  check("Friends has no Lodge text on the page", !(await ev(`/Lodge|LDG-/.test(document.body.innerText)`)));
  check("Friends draft control is disabled", await ev(`document.getElementById('draft').disabled === true`));
  check("Friends Lodge request is not found (same as an unknown client)", (await ev(`fetch('/api/week?client=lodge&week=${WEEK}').then(r => r.status)`)) === 404);
  check("Friends export of Lodge is not found", (await ev(`fetch('/api/export?client=lodge&week=${WEEK}').then(r => r.status)`)) === 404);
  await focusAndActivate(`document.getElementById('export')`, enter);
  await waitFor(`document.querySelector('#export-out code')`);
  await exportKeyboard("friends-desktop-1440", join(OUT, "downloads", "friends-desktop-1440"), "friends");
  await tabCoverage("friends-desktop-1440");
  await shot("friends-desktop-1440.png");
  await viewport(friends.entry, HANDSET);
  await waitFor(`document.getElementById('persona').textContent.indexOf('Friends') >= 0`);
  check("Friends handset has no horizontal overflow", !(await ev(`document.documentElement.scrollWidth > document.documentElement.clientWidth`)));
  await tabCoverage("friends-handset-390");
  await shot("friends-handset-390.png");
  await stopPilot(friends);
  report.ok = true;
} catch (err) {
  report.ok = false;
  report.error = String(err && err.message || err);
  console.error("RESULT: FAILED -", report.error);
} finally {
  try { if (ws) ws.close(); } catch {}
  for (const c of children) { try { c.kill(); } catch {} }
  await sleep(500);
  report.leftRunning = children.filter((c) => alive(c.pid)).map((c) => c.pid);
  report.finishedAt = new Date().toISOString();
  writeFileSync(join(OUT, "report.json"), JSON.stringify(report, null, 2));
  console.log(`report: ${join(OUT, "report.json")}`);
  console.log(`processes left running: ${report.leftRunning.length}`);
}
if (!report.ok) process.exit(1);
console.log("RESULT: PASSED");
