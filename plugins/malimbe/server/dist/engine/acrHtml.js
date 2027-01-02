import { EN_DOCUMENT } from "../rules/standards.js";
import { findRedacted } from "./redact.js";
/** VPAT 2.5 (WCAG edition) HTML for an ACR draft, plus a short markdown summary for tool replies. */
const esc = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Escape, then turn `rule-id` spans into <code>. */
const remarkHtml = (s) => esc(s).replace(/`([^`]+)`/g, "<code>$1</code>");
const LEVEL_CLASS = {
    "Supports": "ok",
    "Partially Supports": "part",
    "Does Not Support": "no",
    "Not Applicable": "na",
    "Not Evaluated": "ne",
};
const BASIS_WORDS = { automated: "Malimbe's automated checks", reviewer: "Reviewer", standard: "W3C errata", unassessed: "Not evaluated by Malimbe" };
const STYLE = `<style>
:root{color-scheme:light;--ink:#111318;--muted:#4a5060;--line:#c9ced8;--bg:#fff;--focus:#1f4e8c}
*{box-sizing:border-box}body{margin:0;font:16px/1.5 system-ui,-apple-system,"Segoe UI",Roboto,sans-serif;color:var(--ink);background:var(--bg)}
.wrap{max-width:72rem;margin:0 auto;padding:1.5rem;overflow-wrap:anywhere}
.skip{position:absolute;left:-999px}.skip:focus{left:1rem;top:1rem;background:#fff;padding:.5rem;outline:3px solid var(--focus)}
a:focus-visible,[tabindex]:focus-visible{outline:3px solid var(--focus);outline-offset:2px}
h1{font-size:1.75rem;line-height:1.2;margin:.25rem 0 .5rem}h2{font-size:1.3rem;margin:2rem 0 .5rem}
.eyebrow{color:var(--muted);margin:0}.draft{border:2px solid #8a5a00;background:#fff7e6;padding:.75rem 1rem;margin:1rem 0}
.summary{display:flex;flex-wrap:wrap;gap:.5rem;list-style:none;padding:0}.summary li{border:1px solid var(--line);padding:.4rem .7rem}
.table-wrap{overflow-x:auto}table{border-collapse:collapse;width:100%;overflow-wrap:break-word}th,td{border:1px solid var(--line);padding:.5rem;text-align:left;vertical-align:top}
thead th{background:#eef1f6}tbody th{font-weight:600;width:26%}td.level{width:18%}
.lvl{display:inline-block;padding:.1rem .4rem;font-weight:600}.ok{background:#e3f4e8;color:#14532d}.part{background:#fdf0d5;color:#6b4100}
.no{background:#fbe3e1;color:#8a1c12}.na{background:#eceef2;color:#2e3440}.ne{background:#e9e6f5;color:#3d2f7a}
.basis{display:block;color:var(--muted);font-size:.85rem;margin-top:.25rem}code{font-size:.9em;background:#f2f4f7;padding:0 .2rem}
@media (forced-colors:active){.lvl{border:1px solid CanvasText}}
@media print{.table-wrap{overflow:visible}tr{break-inside:avoid}thead{display:table-header-group}.skip{display:none}}
</style>`;
function rowHtml(r) {
    const basis = r.basis === "reviewer" && r.override?.reviewer ? `Reviewer: ${r.override.reviewer}` : BASIS_WORDS[r.basis];
    return `<tr><th scope="row">${esc(`${r.criterion} ${r.name}`)} (Level ${r.wcagLevel})</th>`
        + `<td class="level"><span class="lvl ${LEVEL_CLASS[r.conformance]}">${esc(r.conformance)}</span><span class="basis">Decided by: ${esc(basis)}</span></td>`
        + `<td>${remarkHtml(r.remarks)}</td></tr>`;
}
function tableHtml(id, title, rows) {
    return `<h2 id="${id}">${esc(title)}</h2><div class="table-wrap" role="region" tabindex="0" aria-labelledby="${id}">`
        + `<table aria-labelledby="${id}"><thead><tr><th scope="col">Criteria</th><th scope="col">Conformance Level</th>`
        + `<th scope="col">Remarks and Explanations</th></tr></thead><tbody>${rows.map(rowHtml).join("")}</tbody></table></div>`;
}
function enRowHtml(row) {
    const basis = row.basis === "reviewer" && row.override?.reviewer ? `Reviewer: ${row.override.reviewer}` : BASIS_WORDS[row.basis];
    const condition = row.when ?? "Unconditional in the source table.";
    const wcag = row.wcag ? `<span class="basis">WCAG ${esc(row.wcag)}</span>` : "";
    return `<tr><th scope="row">${esc(`${row.clause} ${row.name}`)}${wcag}</th>`
        + `<td class="level"><span class="lvl ${LEVEL_CLASS[row.conformance]}">${esc(row.conformance)}</span><span class="basis">Decided by: ${esc(basis)}</span></td>`
        + `<td>${esc(condition)}<span class="basis">Annex A, Table ${esc(row.table)}</span></td>`
        + `<td>${remarkHtml(row.remarks)}</td></tr>`;
}
function enTableHtml(decision) {
    const title = `Table 3: EN 301 549 ${decision.edition} clauses`;
    const notEvaluated = decision.summary.byLevel["Not Evaluated"];
    const unassessed = decision.summary.unassessed;
    const levels = Object.entries(decision.summary.byLevel)
        .filter(([, count]) => count)
        .map(([level, count]) => `<li><b>${count}</b> ${esc(level)}</li>`)
        .join("");
    return `<h2 id="table-en">${esc(title)}</h2><p>${esc(decision.document)}. Clauses without a matching Malimbe check start as Not Evaluated; reviewer decisions and reasons are shown in the rows. Applicability conditions are from Annex A.</p>`
        + `<ul class="summary" aria-label="EN 301 549 ${esc(decision.edition)} conformance levels">${levels}</ul>`
        + `<p>${decision.rows.length} clauses; ${notEvaluated} remain Not Evaluated and need human assessment. ${unassessed} have no matching Malimbe check.</p>`
        + `<div class="table-wrap" role="region" tabindex="0" aria-labelledby="table-en"><table aria-labelledby="table-en"><thead><tr>`
        + `<th scope="col">Clause</th><th scope="col">Conformance Level</th><th scope="col">Applicability</th><th scope="col">Remarks and Explanations</th></tr></thead>`
        + `<tbody>${decision.rows.map(enRowHtml).join("")}</tbody></table></div>`;
}
function infoTable(draft) {
    const rows = [
        ["Name of Product/Version", draft.productName],
        ["Report Date", draft.reportDate || `Draft of ${draft.updatedAt.slice(0, 10)}`],
        ["Product Description", draft.productDescription || "Not given."],
        ["Contact Information", draft.contact || "Not given."],
        ["Evaluation Methods Used", "See Scope and evaluation methods."],
    ];
    return `<div class="table-wrap" role="region" tabindex="0" aria-label="Report information"><table aria-label="Report information">`
        + `<tbody>${rows.map(([a, b]) => `<tr><th scope="row">${esc(a)}</th><td>${esc(b)}</td></tr>`).join("")}</tbody></table></div>`;
}
function problemsHtml(draft) {
    if (!draft.problems?.length)
        return "";
    return ` What did not run:<ul>${draft.problems.map((p) => `<li>${esc(p)}</li>`).join("")}</ul>`;
}
function methodsHtml(draft) {
    const engines = [`Malimbe ${draft.malimbebaVersion}`, draft.axeVersion && `axe-core ${draft.axeVersion}`, draft.browserVersion && `Chrome ${draft.browserVersion} (headless)`]
        .filter(Boolean).join(", ");
    const redacted = (draft.redact ?? []).some((t) => t.trim());
    const pages = draft.pages.map((p) => `<li>${esc(p.name)}${redacted ? "" : `: ${esc(p.url)}`}</li>`).join("");
    const withheld = redacted ? " Page addresses are withheld because this report is redacted." : "";
    const standards = draft.enEdition
        ? `<p>The report also maps to ${esc(EN_DOCUMENT[draft.enEdition])}. Clauses without a matching Malimbe check start as Not Evaluated; reviewer decisions and reasons are shown in the rows.</p>`
        : "";
    return `<h2 id="scope">Scope and evaluation methods</h2><p>Pages evaluated (${draft.pages.length}):${withheld}</p><ul>${pages}</ul><ol>`
        + `<li><strong>Automated and scripted testing with Malimbe.</strong> ${esc(engines)}. Per page: axe-core WCAG 2.2 A and AA rules with Malimbe's own rules and rendered checks (a11y_audit_url), a keyboard Tab walk, a reading-order check and a status-message check. Evidence: ${esc(draft.source)}.${problemsHtml(draft)}</li>`
        + `<li><strong>Manual screen reader testing.</strong> ${esc(draft.manualScreenReader || "Not yet done.")}</li>`
        + `<li><strong>Other manual testing.</strong> ${esc(draft.manualOther || "Not yet done.")}</li></ol>`
        + `<h3>How each level is decided</h3><p>Each level follows from the evidence in its remarks: a WCAG failure on most pages is Does Not Support, on fewer pages Partially Supports; a criterion about forms or sign-in with none on any page is Not Applicable (media criteria stay Not Evaluated until a person confirms there is no media, because players that load on click are not seen); a criterion no Malimbe check covers, or whose check did not run on every page, is Not Evaluated; otherwise Supports, meaning no known defects from the checks named in the remark. Items flagged for review do not change a level. A reviewer may decide any level differently; the remark then gives their reason and Malimbe's automatic level.</p>${standards}`;
}
export function acrToHtml(draft, decision) {
    const { rows, summary } = decision;
    const total = rows.length;
    const enNotEvaluated = decision.en?.summary.byLevel["Not Evaluated"] ?? 0;
    const draftNote = summary.automatedOnly || enNotEvaluated
        ? `<p class="draft" role="note"><strong>Draft.</strong> ${summary.automatedOnly} of ${total} levels come from Malimbe's automated checks alone and no reviewer has confirmed them. ${enNotEvaluated ? `${enNotEvaluated} EN 301 549 clauses remain Not Evaluated and need human assessment. ` : ""}Automated checks are necessary, not sufficient: every criterion also has a manual check.</p>`
        : "";
    const counts = Object.entries(summary.byLevel).filter(([, n]) => n)
        .map(([l, n]) => `<li><b>${n}</b> ${esc(l)}</li>`).join("");
    const editionLabel = decision.en ? `WCAG and EN 301 549 ${decision.en.edition} · VPAT® 2.5 International Edition` : "WCAG Edition · VPAT® 2.5";
    const body = `<a class="skip" href="#content">Skip to main content</a><div class="wrap"><header>`
        + `<p class="eyebrow">Accessibility Conformance Report · ${esc(editionLabel)}</p><h1>${esc(draft.title)}</h1></header>`
        + `<main id="content">${draftNote}<ul class="summary" aria-label="WCAG 2.2 A/AA conformance levels">${counts}</ul>${infoTable(draft)}${methodsHtml(draft)}`
        + tableHtml("table-a", "Table 1: Success Criteria, Level A", rows.filter((r) => r.wcagLevel === "A"))
        + tableHtml("table-aa", "Table 2: Success Criteria, Level AA", rows.filter((r) => r.wcagLevel === "AA"))
        + (decision.en ? enTableHtml(decision.en) : "")
        + `<h2 id="limits">Limits</h2><p>This report covers only the pages listed, as they were on the test dates. VPAT® is a registered service mark of the Information Technology Industry Council (ITI).</p></main></div>`;
    const html = `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1"><title>${esc(draft.title)} (VPAT 2.5 ${decision.en ? "International" : "WCAG"})</title>${STYLE}</head><body>${body}</body></html>`;
    const hit = findRedacted(draft.redact, [["report", html]]);
    if (hit)
        throw new Error(`The report still contains "${hit.term}", which this ACR redacts. Rename the pages or edit the details first.`);
    return html;
}
export function acrToMarkdown(draft, decision, files = {}) {
    const { summary, rows } = decision;
    const counts = Object.entries(summary.byLevel).filter(([, n]) => n).map(([l, n]) => `${l} ${n}`).join(" · ");
    const notable = rows.filter((r) => r.conformance === "Does Not Support" || r.conformance === "Partially Supports")
        .map((r) => `- **${r.criterion} ${r.name}: ${r.conformance}.** ${r.remarks.split(" Manual check:")[0]}`);
    const enNotable = decision.en?.rows
        .filter((r) => r.conformance === "Does Not Support" || r.conformance === "Partially Supports")
        .map((r) => `- **EN ${r.clause} ${r.name}: ${r.conformance}.** ${r.remarks.split(" Manual check:")[0]}`) ?? [];
    const enCounts = decision.en
        ? Object.entries(decision.en.summary.byLevel)
            .filter(([, count]) => count)
            .map(([level, count]) => `${count} ${level}`)
            .join(" · ")
        : "";
    const enNotEvaluated = decision.en?.summary.byLevel["Not Evaluated"] ?? 0;
    return [
        `# ACR draft \`${draft.id}\`: ${draft.title}`,
        `${draft.pages.length} pages · ${counts}`,
        `Decided by automated checks alone: ${summary.automatedOnly} of ${rows.length}; by a reviewer: ${summary.reviewed}.`,
        notable.length ? `## Failures\n${notable.join("\n")}` : "No WCAG failures found by Malimbe's checks.",
        ...(decision.en ? [`## ${decision.en.document}`, `${decision.en.rows.length} clauses · ${enCounts} · ${enNotEvaluated} remain Not Evaluated and need human assessment; ${decision.en.summary.unassessed} have no matching Malimbe check.`, enNotable.length ? `### EN 301 549 findings\n${enNotable.join("\n")}` : "No EN 301 549 failures found by Malimbe's mapped checks."] : []),
        files.html ? `HTML: \`${files.html}\`` : "",
        files.pdf ? `PDF: \`${files.pdf}\`` : "",
        `To change a level, give a reason: a11y_acr_set_level, or the ACR page in Malimbe's UI (\`malimbeba-ui\`, then /acr.html).`,
    ].filter(Boolean).join("\n\n");
}
