import type { ExportPack } from "./contracts";

const esc = (s: string) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");

/**
 * Renders the approved pack as static HTML. Every text node is wrapped in <bdi> so mixed-direction text stays isolated.
 * A caption's <bdi> repeats its field's direction: a bare <bdi> guesses from the first letter, which would lay out Arabic
 * that starts with a Latin name left-to-right.
 */
export function renderExportHtml(pack: ExportPack): string {
  const m = pack.manifest;
  const pieces = m.revisions.map((r) => {
    const ar = r.fields.caption_ar
      ? `\n    <p lang="ar" dir="rtl"><bdi dir="rtl">${esc(r.fields.caption_ar)}</bdi></p>`
      : "";
    return `  <article data-piece="${esc(r.pieceId)}" data-revision="${esc(r.revisionId)}">
    <h2 lang="en" dir="ltr"><bdi>${esc(r.fields.title)}</bdi></h2>
    <p lang="en" dir="ltr"><bdi dir="ltr">${esc(r.fields.caption_en)}</bdi></p>${ar}
  </article>`;
  });
  const skipped = m.skipped.map((s) => `  <li data-piece="${esc(s.pieceId)}">${esc(s.pieceId)}: ${esc(s.reason)}</li>`);
  return `<!doctype html>
<html lang="en" dir="ltr">
<head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(m.clientId)} ${esc(m.weekStart)}</title></head>
<body>
<main data-pack-hash="${esc(m.packHash)}">
${pieces.join("\n")}
<section aria-label="not exported">
  <ul>
${skipped.join("\n")}
  </ul>
</section>
</main>
</body>
</html>
`;
}
