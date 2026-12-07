// Single static page for the A9 local pilot. Plain DOM code, no framework, no external assets. All server data is written with textContent.
// Every label and action is a native control so keyboard use works without extra script.
export const UI_PAGE = `<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Studio local pilot (synthetic)</title>
<style>
:root { --ink:#1d1b18; --muted:#5b5650; --paper:#fbfaf7; --line:#d8d3ca; --accent:#1f5f5b; --warn:#8a3b12; --ok:#2e6b30; --focus:#0b57d0; }
* { box-sizing: border-box; }
html, body { max-width: 100%; overflow-x: hidden; }
body { margin: 0; font: 16px/1.5 system-ui, "Segoe UI", "Noto Naskh Arabic", "Noto Sans Arabic", Tahoma, sans-serif; color: var(--ink); background: var(--paper); }
.banner { background: #fff3c4; border-bottom: 2px solid #c9a100; padding: 8px 16px; font-weight: 600; }
main { max-width: 1180px; margin: 0 auto; padding: 16px; }
h1 { font-size: 1.35rem; margin: 8px 0; }
h2 { font-size: 1.1rem; margin: 0 0 8px; }
section { border: 1px solid var(--line); border-radius: 8px; background: #fff; padding: 12px 14px; margin: 12px 0; }
button, select, textarea, input { font: inherit; max-width: 100%; }
button { min-height: 44px; padding: 6px 14px; margin: 4px 6px 4px 0; border-radius: 6px; border: 1px solid var(--accent); background: #fff; color: var(--accent); cursor: pointer; }
button.primary { background: var(--accent); color: #fff; }
button:disabled { opacity: .5; cursor: not-allowed; }
:focus-visible { outline: 3px solid var(--focus); outline-offset: 2px; }
textarea, select, input[type=text] { width: 100%; min-height: 44px; padding: 8px; border: 1px solid var(--line); border-radius: 6px; }
textarea { min-height: 80px; }
label { display: block; font-weight: 600; margin: 8px 0 4px; }
.check { display: inline-flex; align-items: center; gap: 6px; font-weight: 400; margin-inline-end: 12px; min-height: 44px; }
.row { display: grid; gap: 12px; grid-template-columns: 1fr 1fr; }
.card { border: 1px solid var(--line); border-radius: 6px; padding: 10px; margin: 8px 0; overflow-wrap: anywhere; }
.meta { color: var(--muted); font-size: .92rem; }
.pill { display: inline-block; padding: 1px 8px; margin: 2px 6px 2px 0; border-radius: 999px; border: 1px solid var(--line); font-size: .85rem; }
.msg { min-height: 1.5em; font-weight: 600; }
.msg.err { color: var(--warn); }
.msg.ok { color: var(--ok); }
iframe { width: 100%; height: 360px; border: 1px solid var(--line); border-radius: 6px; background: #fff; }
.skip-link { position: absolute; left: -999px; top: 0; }
.skip-link:focus { left: 8px; top: 8px; background: #fff; padding: 6px; z-index: 2; }
code { overflow-wrap: anywhere; }
@media (max-width: 600px) { .row { grid-template-columns: 1fr; } main { padding: 10px; } }
</style>
</head>
<body>
<a class="skip-link" href="#main">Skip to content</a>
<div class="banner" role="note">SYNTHETIC LOCAL PILOT · fixtures only · 127.0.0.1 only · nothing is sent, published or charged</div>
<main id="main">
<h1>Studio pilot: one synthetic week, research to export</h1>
<p class="meta" id="persona">Loading</p>

<section aria-labelledby="h-sel">
<h2 id="h-sel">1. Client and week</h2>
<div class="row">
<div><label for="client">Client</label><select id="client"></select></div>
<div><label for="week">Week (Africa/Cairo, Monday to Sunday)</label><input type="text" id="week" value="2027-01-04" readonly aria-describedby="weekhint"><p class="meta" id="weekhint">Only the synthetic pilot week 2027-01-04 to 2027-01-10 is available.</p></div>
</div>
<button type="button" id="load" class="primary">Load client and week</button>
<p class="msg" id="msg" role="status" aria-live="polite"></p>
</section>

<section aria-labelledby="h-res">
<h2 id="h-res">2. Research brief (cited findings)</h2>
<p class="meta">Evidence state is shown as the server computes it, including stale-by-date. Decisions do not change evidence state.</p>
<div id="findings"></div>
</section>

<section aria-labelledby="h-pieces">
<h2 id="h-pieces">3. Draft, revise and approve</h2>
<button type="button" id="draft">Draft week (fake provider, synthetic text)</button>
<div id="pieces"></div>
</section>

<section aria-labelledby="h-dec">
<h2 id="h-dec">4. Client decision (recorded in the local database, not sent)</h2>
<div id="decisions"></div>
</section>

<section aria-labelledby="h-exp">
<h2 id="h-exp">5. Export approved content</h2>
<button type="button" id="export">Build export</button>
<div id="export-out" aria-live="polite"></div>
</section>
</main>
<script>
(function () {
  "use strict";
  var WEEK = "2027-01-04";
  var session = null;
  var current = null;
  var loadSeq = 0;
  var loadedClient = null; // the client whose view is on screen; set only by a successful load

  function $(id) { return document.getElementById(id); }

  function node(tag, attrs, kids) {
    var n = document.createElement(tag);
    if (attrs) {
      Object.keys(attrs).forEach(function (k) {
        var v = attrs[k];
        if (k === "text") n.textContent = v;
        else if (k === "cls") n.className = v;
        else if (k === "on") n.addEventListener("click", v);
        else if (k === "props") Object.keys(v).forEach(function (p) { n[p] = v[p]; });
        else n.setAttribute(k, v);
      });
    }
    (kids || []).forEach(function (c) {
      if (c === null || c === undefined) return;
      n.appendChild(typeof c === "string" ? document.createTextNode(c) : c);
    });
    return n;
  }

  function msg(text, ok) {
    var m = $("msg");
    m.textContent = text;
    m.className = "msg " + (ok ? "ok" : "err");
  }

  function api(method, path, body) {
    var opts = { method: method, headers: {} };
    if (body) {
      opts.headers["content-type"] = "application/json";
      opts.body = JSON.stringify(body);
    }
    return fetch(path, opts).then(function (r) {
      return r.json().then(function (j) { return { ok: r.ok, status: r.status, body: j }; });
    });
  }

  function errorText(r) {
    return (r.body && r.body.error) ? r.body.error : ("Request failed (" + r.status + ")");
  }

  function clientId() { return $("client").value; }

  // Actions are offered only for the client on screen. A pending or failed switch keeps them disabled until a load succeeds.
  function clientReady() { return current !== null && loadedClient !== null && loadedClient === clientId(); }
  function syncGate() {
    var ok = clientReady();
    var writable = !!(session && session.writable);
    $("draft").disabled = !(ok && writable);
    $("export").disabled = !ok;
    if (ok) return;
    ["findings", "pieces", "decisions"].forEach(function (id) {
      $(id).querySelectorAll("button, textarea, select, input").forEach(function (c) { c.disabled = true; });
    });
  }

  function init() {
    api("GET", "/api/session").then(function (r) {
      if (!r.ok) { msg(errorText(r), false); return; }
      session = r.body;
      $("persona").textContent = (session.persona === "owner" ? "Owner view" : "Friends operator view (read-only)") + " · synthetic fixtures · 127.0.0.1 only";
      var sel = $("client");
      sel.textContent = "";
      session.clients.forEach(function (c) { sel.appendChild(node("option", { value: c.id, text: c.label })); });
      syncGate();
      if (session.clients.length === 0) { msg("No client is visible to this persona.", false); return; }
      load();
    }).catch(function () { msg("Cannot reach the local pilot server.", false); });
  }

  // Reloads the view from the server. The after callback runs last, so an action's own status message is not overwritten.
  // Only the newest load may update the page: a reply that arrives after another client was picked is dropped.
  function load(after) {
    var seq = ++loadSeq;
    var callback = typeof after === "function" ? after : null;
    var requested = clientId();
    api("GET", "/api/week?client=" + encodeURIComponent(requested) + "&week=" + WEEK).then(function (r) {
      if (seq !== loadSeq) return;
      if (!r.ok) { msg(errorText(r), false); syncGate(); return; }
      current = r.body;
      loadedClient = requested;
      renderFindings();
      renderPieces();
      renderDecisions();
      syncGate();
      $("export-out").textContent = "";
      msg("Loaded " + current.client.label + ", week " + WEEK + ".", true);
      if (callback) callback();
    }).catch(function () { if (seq === loadSeq) msg("Cannot reach the local pilot server.", false); });
  }

  // Runs a write, then reloads so the page shows the server state (including after a rejected write).
  // "keep" names a text field whose typed value is put back after a refused write, so a refusal never loses the note.
  function act(method, path, body, okText, keep) {
    if (!clientReady()) { msg("Load the selected client before acting on it.", false); return; }
    api(method, path, body).then(function (r) {
      var text = r.ok ? okText(r.body) : errorText(r);
      load(function () {
        msg(text, r.ok);
        if (!r.ok && keep) { var field = $(keep.id); if (field) field.value = keep.value; }
      });
    }).catch(function () { msg("Cannot reach the local pilot server.", false); });
  }

  function renderFindings() {
    var box = $("findings");
    box.textContent = "";
    current.findings.forEach(function (f) {
      var buttons = [];
      if (session.writable) {
        [["accepted", "Accept"], ["held", "Hold"], ["rejected", "Reject"]].forEach(function (pair) {
          buttons.push(node("button", {
            type: "button", text: pair[1], "aria-label": pair[1] + " finding " + f.id,
            on: function () {
              act("POST", "/api/finding/decide", { client: current.client.id, findingId: f.id, decision: pair[0] },
                function () { return "Finding " + f.id + " is now " + pair[0] + "."; });
            }
          }));
        });
      }
      box.appendChild(node("article", { cls: "card" }, [
        node("p", null, [
          node("strong", { text: f.id }), " ",
          node("span", { cls: "pill", text: f.category }),
          node("span", { cls: "pill", text: "evidence: " + f.evidenceState }),
          node("span", { cls: "pill", text: "confidence: " + f.confidence }),
          node("span", { cls: "pill", text: "decision: " + f.decision })
        ]),
        node("p", { text: f.finding }),
        node("p", { cls: "meta", text: "Source: " + f.source.title + " / " + f.source.publisher + " / " + f.source.locator }),
        node("p", { cls: "meta", text: "Published " + f.published + " · accessed " + f.accessed + " · review by " + (f.reviewBy || "n/a") }),
        node("p", { cls: "meta", text: "Caveat: " + f.caveat }),
        node("p", { cls: "meta", text: "Suggested action: " + f.suggestedAction }),
        node("div", null, buttons)
      ]));
    });
  }

  function renderPieces() {
    var box = $("pieces");
    box.textContent = "";
    if (current.pieces.length === 0) box.appendChild(node("p", { text: "No pieces in this week for this view." }));
    var ro = !session.writable;
    current.pieces.forEach(function (p) {
      var rev = p.revision;
      var approvedHere = !!(p.approval && p.approval.revisionId === rev.id);
      var arabicNeeded = !!rev.fields.caption_ar && !rev.arabicReviewed;
      var approvalNote = approvedHere ? "Approved: this revision."
        : (arabicNeeded ? "Arabic text needs the owner's review of this exact revision before approval."
        : (p.approval ? "The approval is for an earlier revision; approve this one to export it." : "Not approved."));
      var en = node("textarea", { id: "en-" + p.id, lang: "en", dir: "ltr", rows: "3", "aria-label": "Caption (English) for " + p.id,
        props: { value: rev.fields.caption_en || "", readOnly: ro } });
      var ar = node("textarea", { id: "ar-" + p.id, lang: "ar", dir: "rtl", rows: "3", "aria-label": "Caption (Egyptian Arabic) for " + p.id,
        props: { value: rev.fields.caption_ar || "", readOnly: ro } });
      var saveBtn = node("button", { type: "button", text: "Save revision", props: { disabled: ro },
        on: function () {
          act("POST", "/api/revision/save", { client: current.client.id, pieceId: p.id, baseRevisionId: rev.id,
            caption_en: en.value, caption_ar: ar.value },
            function (b) { return "Saved " + p.id + " as revision " + b.id + " (number " + b.number + ")."; });
        } });
      // A revision that had changes requested cannot be resubmitted as-is (the server refuses it): edit it first.
      var refusedHere = !!p.reviewRequest && p.reviewRequest.revisionId === rev.id;
      var submitBtn = node("button", { type: "button", text: "Submit for review", props: { disabled: ro || p.status !== "draft" || refusedHere },
        on: function () {
          act("POST", "/api/submit", { client: current.client.id, pieceId: p.id, revisionId: rev.id },
            function (b) { return "Submitted " + b.id + " for review (status " + b.status + ")."; });
        } });
      // 500 is the server's limit on the raw note text (it checks the string length before trimming); the browser counts the same units.
      var rrNote = node("textarea", { id: "rr-" + p.id, rows: "2", maxlength: "500", "aria-label": "Internal note for changes on " + p.id,
        props: { value: "", readOnly: ro } });
      var requestBtn = node("button", { type: "button", text: "Request changes (internal)", props: { disabled: ro || p.status !== "in_review" },
        on: function () {
          var typed = rrNote.value;
          act("POST", "/api/review/request-changes", { client: current.client.id, pieceId: p.id, revisionId: rev.id, note: typed },
            function (b) { return "Changes requested on " + b.id + "; it is draft again. Edit to create a new revision, then submit it."; },
            { id: "rr-" + p.id, value: typed });
        } });
      var approveBtn = node("button", { type: "button", text: "Approve this revision", props: { disabled: ro || p.status === "blocked" || approvedHere || arabicNeeded },
        on: function () {
          act("POST", "/api/approval", { client: current.client.id, pieceId: p.id, revisionId: rev.id },
            function (b) { return "Approved " + b.pieceId + " at revision " + b.revisionId + "."; });
        } });
      var arBtn = node("button", { type: "button", text: "Mark Arabic reviewed", props: { disabled: ro || !rev.fields.caption_ar || rev.arabicReviewed },
        on: function () {
          act("POST", "/api/arabic/review", { client: current.client.id, revisionId: rev.id },
            function () { return "Arabic reviewed for " + p.id + " revision " + rev.id + "."; });
        } });
      box.appendChild(node("article", { cls: "card" }, [
        node("p", null, [
          node("strong", { text: p.id }), " ",
          node("span", { cls: "pill", text: p.date }),
          node("span", { cls: "pill", text: p.format }),
          node("span", { cls: "pill", text: "status: " + p.status }),
          node("span", { cls: "pill", text: "revision " + rev.number }),
          node("span", { cls: "pill", text: rev.arabicReviewed ? "Arabic reviewed" : "Arabic not reviewed" })
        ]),
        node("p", { cls: "meta", text: approvalNote }),
        p.status === "blocked" ? node("p", { cls: "meta", text: "Blocked in the fixture: this piece cannot be approved." }) : null,
        node("label", { "for": "en-" + p.id, text: "Caption (English)" }),
        en,
        node("label", { "for": "ar-" + p.id, text: "Caption (Egyptian Arabic)" }),
        ar,
        p.reviewRequest ? node("p", { cls: "meta", text: "Internal changes requested on revision " + p.reviewRequest.revisionId + ": " + p.reviewRequest.note }) : null,
        node("label", { "for": "rr-" + p.id, text: "Internal note for changes (owner, not shown to clients)" }),
        rrNote,
        node("div", null, [saveBtn, submitBtn, requestBtn, arBtn, approveBtn])
      ]));
    });
  }

  function renderDecisions() {
    var box = $("decisions");
    box.textContent = "";
    var approved = current.pieces.filter(function (p) { return p.approval && p.approval.revisionId === p.revision.id; });
    if (approved.length === 0) { box.appendChild(node("p", { text: "No current approval to record a decision for." })); return; }
    approved.forEach(function (p) {
      var a = p.approval;
      var ro = !session.writable;
      var outcome = node("select", { id: "outcome-" + a.id, "aria-label": "Client outcome for " + p.id, props: { disabled: ro } }, [
        node("option", { value: "approved", text: "approved" }),
        node("option", { value: "changes_requested", text: "changes_requested" }),
        node("option", { value: "no_response", text: "no_response" })
      ]);
      var fieldBoxes = ["title", "caption_en", "caption_ar"].map(function (f) {
        return node("label", { cls: "check" }, [node("input", { type: "checkbox", value: f, props: { disabled: ro } }), f]);
      });
      var note = node("textarea", { id: "note-" + a.id, rows: "2", maxlength: "500", "aria-label": "Client note for " + p.id,
        props: { disabled: ro } });
      var rec = node("button", { type: "button", text: "Record WhatsApp decision (not sent)", props: { disabled: ro },
        on: function () {
          var fields = [];
          fieldBoxes.forEach(function (lbl) {
            var cb = lbl.querySelector("input");
            if (cb && cb.checked) fields.push(cb.value);
          });
          act("POST", "/api/decision", { client: current.client.id, approvalId: a.id, outcome: outcome.value,
            note: note.value, fieldsRequested: fields },
            function (b) { return "Recorded decision " + b.id + " (" + b.outcome + "). Nothing was sent."; });
        } });
      box.appendChild(node("article", { cls: "card" }, [
        node("p", null, [node("strong", { text: p.id }), " ", node("span", { cls: "pill", text: "approval " + a.id })]),
        node("label", { "for": "outcome-" + a.id, text: "Client outcome" }),
        outcome,
        node("p", { cls: "meta", text: "Fields to reopen (only for changes_requested):" }),
        node("div", null, fieldBoxes),
        node("label", { "for": "note-" + a.id, text: "Client note (synthetic)" }),
        note,
        node("div", null, [rec])
      ]));
    });
  }

  function renderExport(b) {
    var out = $("export-out");
    out.textContent = "";
    out.appendChild(node("p", null, [node("strong", { text: "packHash " }), node("code", { text: b.hashes.packHash })]));
    out.appendChild(node("p", { cls: "meta", text: "manifest.json sha256 " + b.hashes.manifestJson }));
    out.appendChild(node("p", { cls: "meta", text: "index.html sha256 " + b.hashes.indexHtml }));
    var list = node("ul");
    b.manifest.revisions.forEach(function (r) {
      list.appendChild(node("li", { text: r.pieceId + " · revision " + r.revisionId + " · " + r.status + " · client decision " + (r.clientDecisionId || "none") }));
    });
    b.manifest.skipped.forEach(function (s) {
      list.appendChild(node("li", { text: s.pieceId + " skipped (" + s.reason + ")" }));
    });
    if (!b.manifest.revisions.length && !b.manifest.skipped.length) list.appendChild(node("li", { text: "No pieces in this week." }));
    out.appendChild(list);
    var frame = node("iframe", { title: "Export preview (synthetic)", sandbox: "", srcdoc: b.indexHtml });
    var region = node("div", { id: "export-preview", role: "region", "aria-label": "Export preview (synthetic)" }, [frame]);
    region.hidden = true;
    var toggle = node("button", { type: "button", id: "export-preview-toggle", "aria-expanded": "false", "aria-controls": "export-preview", text: "Show export preview" });
    function setPreview(open) {
      region.hidden = !open;
      toggle.setAttribute("aria-expanded", open ? "true" : "false");
      toggle.textContent = open ? "Hide export preview" : "Show export preview";
    }
    toggle.addEventListener("click", function () { setPreview(region.hidden); });
    var download = node("button", { type: "button", id: "export-download", text: "Download approved export (HTML)" });
    download.addEventListener("click", function () {
      var blob = new Blob([b.indexHtml], { type: "text/html;charset=utf-8" });
      var url = URL.createObjectURL(blob);
      var link = node("a", { href: url, download: "studio-export-" + clientId() + "-" + WEEK + ".html" });
      document.body.appendChild(link);
      link.click();
      link.remove();
      setTimeout(function () { URL.revokeObjectURL(url); }, 1000);
    });
    var controls = node("div", null, [toggle, download, region]);
    controls.addEventListener("keydown", function (e) {
      if (e.key === "Escape" && !region.hidden) { setPreview(false); toggle.focus(); }
    });
    out.appendChild(controls);
  }

  $("load").addEventListener("click", load);
  $("client").addEventListener("change", function () {
    syncGate();
    msg("Loading the selected client...", true);
    load();
  });
  $("draft").addEventListener("click", function () {
    act("POST", "/api/draft", { client: clientId(), week: WEEK },
      function (b) { return "Drafted " + b.created.length + " piece(s) with the fake provider (synthetic text)."; });
  });
  $("export").addEventListener("click", function () {
    if (!clientReady()) { msg("Load the selected client before exporting it.", false); return; }
    api("GET", "/api/export?client=" + encodeURIComponent(clientId()) + "&week=" + WEEK).then(function (r) {
      if (!r.ok) { msg(errorText(r), false); return; }
      renderExport(r.body);
      msg("Export built from approved, current revisions only.", true);
    }).catch(function () { msg("Cannot reach the local pilot server.", false); });
  });
  init();
})();
</script>
</body>
</html>
`;
