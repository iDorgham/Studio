// Single static page for the A9 local pilot. Plain DOM code, no framework, no external assets. All server data is written with textContent.
// Every label and action is a native control so keyboard use works without extra script.
export const UI_PAGE = `<!doctype html>
<html lang="en" dir="ltr">
<head>
<meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1">
<title>Studio local pilot (synthetic)</title>
<style>
:root { color-scheme: light dark; --ink:#1d1b18; --muted:#5b5650; --paper:#fbfaf7; --surface:#ffffff; --line:#d8d3ca; --accent:#1f5f5b; --on-accent:#ffffff; --banner:#fff3c4; --warn:#8a3b12; --ok:#2e6b30; --focus:#0b57d0; }
@media (prefers-color-scheme: dark) { :root { --ink:#f0ede6; --muted:#bcb5aa; --paper:#161513; --surface:#201e1b; --line:#4a453e; --accent:#8bd6cf; --on-accent:#10100e; --banner:#3d3200; --warn:#f2a880; --ok:#93d495; --focus:#8ab4f8; } }
* { box-sizing: border-box; }
html, body { max-width: 100%; overflow-x: hidden; }
body { margin: 0; font: 16px/1.5 system-ui, "Segoe UI", "Noto Naskh Arabic", "Noto Sans Arabic", Tahoma, sans-serif; color: var(--ink); background: var(--paper); }
.banner { background: var(--banner); border-bottom: 2px solid #c9a100; padding: 8px 16px; font-weight: 600; }
main { max-width: 1180px; margin: 0 auto; padding: 16px; }
h1 { font-size: 1.35rem; margin: 8px 0; }
h2 { font-size: 1.1rem; margin: 0 0 8px; }
section { border: 1px solid var(--line); border-radius: 8px; background: var(--surface); padding: 12px 14px; margin: 12px 0; }
button, select, textarea, input { font: inherit; max-width: 100%; }
button { min-height: 44px; padding: 6px 14px; margin: 4px 6px 4px 0; border-radius: 6px; border: 1px solid var(--accent); background: var(--surface); color: var(--accent); cursor: pointer; }
button.primary { background: var(--accent); color: var(--on-accent); }
button:disabled { opacity: .5; cursor: not-allowed; }
:focus-visible, .card:focus { outline: 3px solid var(--focus); outline-offset: 2px; }
textarea, select, input[type=text] { width: 100%; min-height: 44px; padding: 8px; border: 1px solid var(--line); border-radius: 6px; background: var(--surface); color: var(--ink); }
textarea:read-only, input:read-only { border-style: dashed; }
.preview { border-inline-start: 3px solid var(--line); padding-inline-start: 10px; margin: 8px 0; }
.preview p { margin: 4px 0; }
.unsaved { color: var(--warn); font-weight: 600; }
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
  var drafts = {}; // typed but unsaved piece text, kept across reloads while the piece is still on the same revision

  function $(id) { return document.getElementById(id); }
  // Isolates stored text, so Arabic inside an English line (or the reverse) cannot reorder its surroundings.
  function bdi(text) { return node("bdi", { text: text }); }
  // A reload rebuilds the cards, which drops the focused control. Put focus back on it, or on its card if it is now disabled.
  function restoreFocus(id, cardId) {
    if (document.activeElement && document.activeElement !== document.body) return;
    var target = id ? $(id) : null;
    if (!target || target.disabled) target = cardId ? $(cardId) : null;
    if (target) target.focus();
  }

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
    var used = document.activeElement;
    var usedId = used ? used.id : "";
    var card = used && used.closest ? used.closest("article") : null;
    var cardId = card ? card.id : "";
    api(method, path, body).then(function (r) {
      var text = r.ok ? okText(r.body) : errorText(r);
      load(function () {
        msg(text, r.ok);
        if (!r.ok && keep) { var field = $(keep.id); if (field) field.value = keep.value; }
        restoreFocus(usedId, cardId);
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
            id: "decide-" + f.id + "-" + pair[0], type: "button", text: pair[1], "aria-label": pair[1] + " finding " + f.id,
            on: function () {
              act("POST", "/api/finding/decide", { client: current.client.id, findingId: f.id, decision: pair[0] },
                function () { return "Finding " + f.id + " is now " + pair[0] + "."; });
            }
          }));
        });
      }
      box.appendChild(node("article", { id: "finding-" + f.id, cls: "card", tabindex: "-1" }, [
        node("p", null, [
          node("strong", { text: f.id }), " ",
          node("span", { cls: "pill", text: f.category }),
          node("span", { cls: "pill", text: "evidence: " + f.evidenceState }),
          node("span", { cls: "pill", text: "confidence: " + f.confidence }),
          node("span", { cls: "pill", text: "decision: " + f.decision })
        ]),
        node("p", null, [bdi(f.finding)]),
        node("p", { cls: "meta" }, ["Source: ", bdi(f.source.title), " / ", bdi(f.source.publisher), " / ", bdi(f.source.locator)]),
        node("p", { cls: "meta", text: "Published " + f.published + " · accessed " + f.accessed + " · review by " + (f.reviewBy || "n/a") }),
        node("p", { cls: "meta" }, ["Caveat: ", bdi(f.caveat)]),
        node("p", { cls: "meta" }, ["Suggested action: ", bdi(f.suggestedAction)]),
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
      var clientChanges = p.status === "changes_requested";
      // An edited piece with Arabic needs both facts said: the old approval no longer applies, and review comes first.
      var pending = [
        p.approval && !approvedHere ? "The approval is for an earlier revision; approve this one to export it." : "",
        arabicNeeded ? "Arabic text needs the owner's review of this exact revision before approval." : ""
      ].filter(Boolean).join(" ");
      var approvalNote = clientChanges ? "Client requested changes to " + p.reopenedFields.join(", ") + ". This revision is not exportable; save a new one."
        : (approvedHere ? "Approved: this revision." : (pending || "Not approved."));
      function locked(field) { return ro || (clientChanges && p.reopenedFields.indexOf(field) < 0); }
      var key = current.client.id + ":" + p.id;
      var saved = { title: rev.fields.title || "", caption_en: rev.fields.caption_en || "", caption_ar: rev.fields.caption_ar || "" };
      var cached = drafts[key] && drafts[key].revisionId === rev.id ? drafts[key].values : saved;
      // A client change request can lock a field after it was typed in. A locked field shows, and keeps, only saved text.
      var typed = {};
      Object.keys(saved).forEach(function (f) { typed[f] = locked(f) ? saved[f] : cached[f]; });
      var title = node("input", { id: "title-" + p.id, type: "text", dir: "auto", "aria-label": "Title for " + p.id,
        props: { value: typed.title, readOnly: locked("title") } });
      var en = node("textarea", { id: "en-" + p.id, lang: "en", dir: "ltr", rows: "3", "aria-label": "Caption (English) for " + p.id,
        props: { value: typed.caption_en, readOnly: locked("caption_en") } });
      var ar = node("textarea", { id: "ar-" + p.id, lang: "ar", dir: "rtl", rows: "3", "aria-label": "Caption (Egyptian Arabic) for " + p.id,
        props: { value: typed.caption_ar, readOnly: locked("caption_ar") } });
      var inputs = { title: title, caption_en: en, caption_ar: ar };
      function changedFields() {
        var out = {};
        Object.keys(inputs).forEach(function (f) { if (inputs[f].value !== saved[f]) out[f] = inputs[f].value; });
        return out;
      }
      var saveBtn = node("button", { id: "save-" + p.id, type: "button", text: "Save revision", props: { disabled: ro },
        on: function () {
          // Only changed fields are sent: after a client change request the server refuses any field that was not reopened.
          var body = changedFields();
          body.client = current.client.id;
          body.pieceId = p.id;
          body.baseRevisionId = rev.id;
          act("POST", "/api/revision/save", body,
            function (b) { return "Saved " + p.id + " as revision " + b.id + " (number " + b.number + ")."; });
        } });
      // A revision that had changes requested cannot be resubmitted as-is (the server refuses it): edit it first.
      var refusedHere = !!p.reviewRequest && p.reviewRequest.revisionId === rev.id;
      var submitBtn = node("button", { id: "submit-" + p.id, type: "button", text: "Submit for review", props: { disabled: ro || p.status !== "draft" || refusedHere },
        on: function () {
          act("POST", "/api/submit", { client: current.client.id, pieceId: p.id, revisionId: rev.id },
            function (b) { return "Submitted " + b.id + " for review (status " + b.status + ")."; });
        } });
      // 500 is the server's limit on the raw note text (it checks the string length before trimming); the browser counts the same units.
      var rrNote = node("textarea", { id: "rr-" + p.id, dir: "auto", rows: "2", maxlength: "500", "aria-label": "Internal note for changes on " + p.id,
        props: { value: "", readOnly: ro } });
      var requestBtn = node("button", { id: "request-" + p.id, type: "button", text: "Request changes (internal)", props: { disabled: ro || p.status !== "in_review" },
        on: function () {
          var note = rrNote.value;
          act("POST", "/api/review/request-changes", { client: current.client.id, pieceId: p.id, revisionId: rev.id, note: note },
            function (b) { return "Changes requested on " + b.id + "; it is draft again. Edit to create a new revision, then submit it."; },
            { id: "rr-" + p.id, value: note });
        } });
      var approveBtn = node("button", { id: "approve-" + p.id, type: "button", text: "Approve this revision", props: { disabled: ro || p.status === "blocked" || approvedHere || arabicNeeded || refusedHere },
        on: function () {
          act("POST", "/api/approval", { client: current.client.id, pieceId: p.id, revisionId: rev.id },
            function (b) { return "Approved " + b.pieceId + " at revision " + b.revisionId + "."; });
        } });
      var arBtn = node("button", { id: "arrev-" + p.id, type: "button", text: "Mark Arabic reviewed", props: { disabled: ro || !rev.fields.caption_ar || rev.arabicReviewed },
        on: function () {
          act("POST", "/api/arabic/review", { client: current.client.id, revisionId: rev.id },
            function () { return "Arabic reviewed for " + p.id + " revision " + rev.id + "."; });
        } });
      // Review and approval act on the saved revision, so they wait while the boxes show something else.
      var unsaved = node("p", { cls: "unsaved", text: "Unsaved edits: save a new revision before review or approval." });
      var gated = [submitBtn, requestBtn, arBtn, approveBtn];
      var enabledWhenSaved = gated.map(function (b) { return !b.disabled; });
      function syncDirty() {
        var dirty = Object.keys(changedFields()).length > 0;
        if (dirty) drafts[key] = { revisionId: rev.id, values: { title: title.value, caption_en: en.value, caption_ar: ar.value } };
        else delete drafts[key];
        unsaved.hidden = !dirty;
        gated.forEach(function (b, i) { b.disabled = dirty || !enabledWhenSaved[i]; });
      }
      Object.keys(inputs).forEach(function (f) { inputs[f].addEventListener("input", syncDirty); });
      syncDirty();
      var preview = node("div", { id: "preview-" + p.id, cls: "preview", role: "group", "aria-label": "Saved revision of " + p.id }, [
        node("p", { cls: "meta", text: "Saved revision as it would export:" }),
        node("p", { dir: "auto" }, [bdi(saved.title)]),
        node("p", { lang: "en", dir: "ltr" }, [node("bdi", { dir: "ltr", text: saved.caption_en })]),
        saved.caption_ar ? node("p", { lang: "ar", dir: "rtl" }, [node("bdi", { dir: "rtl", text: saved.caption_ar })]) : null
      ]);
      box.appendChild(node("article", { id: "card-" + p.id, cls: "card", tabindex: "-1" }, [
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
        preview,
        node("label", { "for": "title-" + p.id, text: "Title" }),
        title,
        node("label", { "for": "en-" + p.id, text: "Caption (English)" }),
        en,
        node("label", { "for": "ar-" + p.id, text: "Caption (Egyptian Arabic)" }),
        ar,
        p.reviewRequest ? node("p", { cls: "meta" }, ["Internal changes requested on revision " + p.reviewRequest.revisionId + ": ", bdi(p.reviewRequest.note)]) : null,
        node("label", { "for": "rr-" + p.id, text: "Internal note for changes (owner, not shown to clients)" }),
        rrNote,
        unsaved,
        node("div", null, [saveBtn, submitBtn, requestBtn, arBtn, approveBtn])
      ]));
    });
  }

  function renderDecisions() {
    var box = $("decisions");
    box.textContent = "";
    function approvedNow(p) { return !!(p.approval && p.approval.revisionId === p.revision.id); }
    var shown = current.pieces.filter(function (p) { return approvedNow(p) || p.decisions.length > 0; });
    if (!current.pieces.some(approvedNow)) box.appendChild(node("p", { text: "No current approval to record a decision for." }));
    function history(p) {
      if (p.decisions.length === 0) return null;
      return node("ul", { cls: "history", "aria-label": "Recorded client decisions for " + p.id }, p.decisions.map(function (d) {
        return node("li", null, ["approval " + d.approvalId + " · " + d.channel + " · " + d.outcome + " · recorded " + d.recordedAt + " · note: ", bdi(d.note)]);
      }));
    }
    shown.forEach(function (p) {
      if (!approvedNow(p)) {
        box.appendChild(node("article", { id: "decision-" + p.id, cls: "card", tabindex: "-1" }, [node("p", null, [node("strong", { text: p.id })]), history(p)]));
        return;
      }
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
      var note = node("textarea", { id: "note-" + a.id, dir: "auto", rows: "2", maxlength: "500", "aria-label": "Client note for " + p.id,
        props: { disabled: ro } });
      var rec = node("button", { id: "record-" + a.id, type: "button", text: "Record WhatsApp decision (not sent)", props: { disabled: ro },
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
      box.appendChild(node("article", { id: "decision-" + p.id, cls: "card", tabindex: "-1" }, [
        node("p", null, [node("strong", { text: p.id }), " ", node("span", { cls: "pill", text: "approval " + a.id })]),
        node("label", { "for": "outcome-" + a.id, text: "Client outcome" }),
        outcome,
        node("p", { cls: "meta", text: "Fields to reopen (only for changes_requested):" }),
        node("div", null, fieldBoxes),
        node("label", { "for": "note-" + a.id, text: "Client note (synthetic)" }),
        note,
        node("div", null, [rec]),
        history(p)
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
    $("export-out").textContent = "";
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
    var requested = clientId();
    var seq = loadSeq;
    api("GET", "/api/export?client=" + encodeURIComponent(requested) + "&week=" + WEEK).then(function (r) {
      if (seq !== loadSeq || requested !== clientId()) return; // the view moved on; this reply is for another state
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
