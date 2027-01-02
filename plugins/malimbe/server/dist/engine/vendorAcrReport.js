import { existsSync, mkdirSync, readFileSync, readdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { checkAcrId, slugForAcr } from "./acrStore.js";
import { findRedacted } from "./redact.js";
import { htmlToPdf } from "./render.js";
const esc = (value) => value.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** Escape, then turn `rule-id` spans into <code>. */
const remarkHtml = (value) => esc(value).replace(/`([^`]+)`/g, "<code>$1</code>");
export function vendorAcrDirectory(root = process.cwd()) {
    return resolve(root, ".malimbeba", "vendor-acr");
}
export function listVendorAcrReports(root = process.cwd()) {
    const dir = vendorAcrDirectory(root);
    if (!existsSync(dir))
        return [];
    return readdirSync(dir)
        .filter((name) => name.endsWith(".json"))
        .map((name) => name.slice(0, -5))
        .flatMap((id) => {
        try {
            const report = JSON.parse(readFileSync(resolve(dir, `${id}.json`), "utf8"));
            return [{ id, title: String(report.title || id), createdAt: String(report.createdAt || "") }];
        }
        catch {
            return [];
        }
    })
        .sort((a, b) => b.createdAt.localeCompare(a.createdAt));
}
/** A report id becomes file and folder names, so it must not spell a redacted name either. */
export function checkVendorAcrId(id, redact) {
    checkAcrId(id);
    for (const term of redact ?? []) {
        const slug = slugForAcr(term);
        if (slug !== "acr" && id.includes(slug)) {
            throw new Error(`The report id "${id}" contains "${term}", which this vendor check redacts. Choose another report id.`);
        }
    }
    return id;
}
function strings(value, where, out) {
    if (typeof value === "string")
        out.push([where, value]);
    else if (Array.isArray(value))
        value.forEach((item, i) => strings(item, `${where}[${i}]`, out));
    else if (value && typeof value === "object") {
        for (const [key, item] of Object.entries(value))
            strings(item, where ? `${where}.${key}` : key, out);
    }
    return out;
}
function failureHtml(f) {
    const where = f.selectors.length ? ` At: ${f.selectors.map((s) => `<code>${esc(s)}</code>`).join(", ")}.` : "";
    const meets = f.personMeets ? `<br>What a person meets: ${esc(f.personMeets)}` : "";
    return `<li><code>${esc(f.ruleId)}</code> ${esc(f.title)}. ${esc(f.page)}: ${f.count} finding${f.count === 1 ? "" : "s"}, `
        + `evidence <code>${esc(f.evidence)}</code>.${where}${meets}</li>`;
}
function rowHtml(row) {
    const failures = row.failures?.length ? `<ul>${row.failures.map(failureHtml).join("")}</ul>` : "";
    return `<tr><th scope="row">${kindLabel(row.kind)}${esc(row.criterion)} ${esc(row.name)}</th>`
        + `<td>${esc(row.vendorLevel)}<span class="basis">${esc(row.vendorRemarks || "No row remarks read.")}</span></td>`
        + `<td>${esc(row.malimbebaLevel)}</td>`
        + `<td>${esc(row.agreement)}<span class="basis">${esc(row.statement)}</span></td>`
        + `<td>${remarkHtml(row.malimbebaRemarks)}${failures}</td></tr>`;
}
const kindLabel = (kind) => (kind === "en" ? "EN " : "WCAG ");
/** How the VPAT treats a criterion Malimbe has a result for. */
function vendorCell(row) {
    if (row.vendorRow === "read")
        return `${esc(row.vendorLevel ?? "")}<span class="basis">The level read from the VPAT.</span>`;
    if (row.vendorRow === "not read")
        return `Not read: ${esc(row.vendorNote ?? "the row's level could not be read.")}`;
    return `No row found<span class="basis">Malimbe found no row in the VPAT that it could tie to this criterion. `
        + `A row that names several criteria, or whose number is in doubt, is under Rows not read.</span>`;
}
function productRowHtml(row) {
    const failures = row.failures?.length ? `<ul>${row.failures.map(failureHtml).join("")}</ul>` : "";
    return `<tr><th scope="row">${kindLabel(row.kind)}${esc(row.criterion)} ${esc(row.name)}</th>`
        + `<td>${vendorCell(row)}</td><td>${esc(row.malimbebaLevel)}</td><td>${esc(row.statement)}${failures}</td></tr>`;
}
function productTable(id, heading, intro, rows) {
    if (!rows.length)
        return "";
    return `<h3 id="${id}">${heading}</h3><p>${intro}</p>`
        + `<div class="table-wrap" role="region" tabindex="0" aria-labelledby="${id}"><table aria-labelledby="${id}">`
        + `<thead><tr><th scope="col">Criterion</th><th scope="col">In the VPAT</th><th scope="col">Malimbe level</th>`
        + `<th scope="col">What Malimbe found</th></tr></thead><tbody>${rows.map(productRowHtml).join("")}</tbody></table></div>`;
}
/**
 * Malimbe's own results for the pages checked. It counts what the checks found and never sums them
 * into a score or a verdict: no count here shows that a product is free of barriers.
 */
function productHtml(product, pageCount) {
    // A report saved before this section existed has no such results.
    if (!product)
        return "";
    const { criteria, findings } = product;
    const counts = [
        `No defect found by the checks that ran: ${criteria.noDefect}.`,
        `Nothing on these pages that the criterion applies to: ${criteria.notApplicable}.`,
        `Not evaluated by Malimbe, so a person has to check: ${criteria.notEvaluated}.`,
        ...(criteria.setByStandard ? [`Set by the W3C errata, not by a check: ${criteria.setByStandard}.`] : []),
    ];
    const found = findings.total
        ? `${findings.total} finding${findings.total === 1 ? "" : "s"}: ${findings.critical} critical, ${findings.serious} serious, `
            + `${findings.moderate} moderate, ${findings.minor} minor. Each finding is counted once, also when it fails more than one criterion.`
        : "No finding fails a criterion on the pages checked.";
    return `<h2 id="product">What Malimbe found in the product</h2>`
        + `<p>These are Malimbe's own results for the ${pageCount} page${pageCount === 1 ? "" : "s"} checked, whatever the VPAT says or leaves out. `
        + `Failures found in ${criteria.failing} of ${criteria.total} WCAG 2.2 Level A and AA criteria.</p>`
        + `<ul>${counts.map((line) => `<li>${line}</li>`).join("")}</ul><p>${found}</p>`
        + `<p>This is what automated and scripted checks found on these pages. It does not show that the product is free of barriers: `
        + `the criteria not evaluated need a person, and pages that were not checked may differ.</p>`
        + productTable("failing", "Criteria with failures", "Every criterion with a failure on a page checked, with how the VPAT treats it.", product.failing)
        + productTable("by-hand", "Rows to compare by hand", "The VPAT has a row for each of these, but its level could not be read for certain. Malimbe's result is set beside it so that a person can read the row and compare.", product.unread);
}
/** The counts a caller shows after a check: what was read, how it compares, and what Malimbe found. */
export function vendorAcrSummary(report) {
    const { rows, unparsed, product } = report.comparison;
    const count = (agreement) => rows.filter((row) => row.agreement === agreement).length;
    return {
        levelsRead: rows.length,
        rowsNotRead: unparsed.length,
        agree: count("Agree"),
        differ: count("Differ"),
        notEvaluated: count("Not evaluated by Malimbe"),
        criteriaWithFailures: product.criteria.failing,
        findings: product.findings.total,
    };
}
const STYLE = `<style>
:root{color-scheme:light;font-family:system-ui,sans-serif;color:#111318}body{margin:0;line-height:1.5}
.wrap{max-width:80rem;margin:auto;padding:1.5rem}
.wrap>h1,.wrap>p,.wrap>ul{overflow-wrap:anywhere}
table{border-collapse:collapse;width:100%}th,td{border:1px solid #69707d;padding:.5rem;text-align:left;vertical-align:top}
thead th{background:#eef1f6}td ul{padding-left:1.1rem}h3{margin-top:1.5rem}.basis{display:block;color:#4a5060;font-size:.9rem}
code{font-size:.9em;overflow-wrap:anywhere}.table-wrap{overflow-x:auto}
[tabindex]:focus-visible{outline:3px solid #1f4e8c;outline-offset:2px}
@media print{.table-wrap{overflow:visible}tr{break-inside:avoid}thead{display:table-header-group}}
</style>`;
export function vendorAcrToHtml(report) {
    const facts = [
        ["Product", report.productName],
        ["Product version in the VPAT", report.vendorProductVersion || "Not given"],
        ["VPAT date", report.vendorReportDate || "Not given"],
        ["Tested by Malimbe", report.testedOn],
        ["VPAT file", report.source],
        ["Checked with", report.engines],
        ["Evidence", report.evidence],
        ...(report.enEdition ? [["EN 301 549 edition", `V${report.enEdition}`]] : []),
    ];
    const pages = report.pages.map((p) => `<li>${esc(p.name)}${p.url ? `: ${esc(p.url)}` : ""}</li>`).join("");
    const withheld = report.redacted ? `<p>Page addresses are withheld because this report is redacted.</p>` : "";
    const list = (heading, intro, items) => items.length ? `<h2>${heading}</h2><p>${intro}</p><ul>${items.join("")}</ul>` : "";
    const comparison = report.comparison.rows.length
        ? `<div class="table-wrap" role="region" tabindex="0" aria-labelledby="comparison"><table aria-labelledby="comparison">`
            + `<thead><tr><th scope="col">Criterion</th><th scope="col">Vendor claim and remarks</th><th scope="col">Malimbe level</th>`
            + `<th scope="col">Comparison</th><th scope="col">Malimbe's remarks and findings</th></tr></thead>`
            + `<tbody>${report.comparison.rows.map(rowHtml).join("")}</tbody></table></div>`
        : `<p>No conformance level could be read from this VPAT, so no level is compared. The rows Malimbe found are listed below with the reason for each, and its own results for the product are above.</p>`;
    return `<!doctype html><html lang="en"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width,initial-scale=1">`
        + `<title>${esc(report.title)}</title>${STYLE}</head><body><main class="wrap"><h1>${esc(report.title)}</h1>`
        + `<ul>${facts.map(([name, value]) => `<li><strong>${name}:</strong> ${esc(value)}</li>`).join("")}</ul>`
        + `<h2>Pages checked</h2>${withheld}<ul>${pages}</ul>`
        + list("What did not run", "Criteria that depend on these checks are not evaluated.", report.problems.map((p) => `<li>${esc(p)}</li>`))
        + productHtml(report.comparison.product, report.pages.length)
        + `<h2 id="comparison">Comparison with the VPAT's levels</h2>${comparison}`
        + list("Rows not read", "These rows state a level, but no supported level could be read from them for certain. Nothing was guessed.", report.comparison.unparsed.map((line) => `<li>${esc(line)}</li>`))
        + list("Rules with no text on what a person meets", "Malimbe's text for these rules does not say what a person meets, so nothing is said about it here.", report.comparison.withoutPersonText.map((r) => `<li><code>${esc(r.ruleId)}</code>: ${esc(r.title)}</li>`))
        + `<h2>Limits</h2><p>Malimbe's levels come from automated and scripted checks of the pages listed, on the date shown. `
        + `"No defect found by the checks named" means those checks found none; it does not show that the vendor's claim holds. `
        + `Criteria that Malimbe does not evaluate need a person. Findings apply to the pages listed, not to the whole product.</p></main></body></html>`;
}
/** The report's two files as text. Throws, before anything is written, if a redacted term is in either. */
export function renderVendorAcrReport(report, redact) {
    checkVendorAcrId(report.id, redact);
    const rendered = { json: JSON.stringify(report, null, 2) + "\n", html: vendorAcrToHtml(report) };
    const hit = findRedacted(redact, [...strings(report, "", []), ["the report page", rendered.html]]);
    if (hit)
        throw new Error(`The report still contains "${hit.term}" (at ${hit.where}), which this vendor check redacts. Nothing was written.`);
    return rendered;
}
export function writeVendorAcrReport(id, rendered, root = process.cwd()) {
    const dir = vendorAcrDirectory(root);
    mkdirSync(dir, { recursive: true });
    const json = resolve(dir, `${checkAcrId(id)}.json`);
    const html = resolve(dir, `${id}.html`);
    writeFileSync(json, rendered.json, "utf8");
    writeFileSync(html, rendered.html, "utf8");
    return { json, html };
}
/** Print the saved report page, which passed the redaction check when it was written. */
export async function writeVendorAcrPdf(report, root = process.cwd()) {
    const dir = vendorAcrDirectory(root);
    const html = readFileSync(resolve(dir, `${checkAcrId(report.id)}.html`), "utf8");
    const pdf = resolve(dir, `${report.id}.pdf`);
    return (await htmlToPdf(html, pdf)) ? pdf : undefined;
}
export function loadVendorAcrReport(id, root = process.cwd()) {
    const dir = vendorAcrDirectory(root);
    const path = resolve(dir, `${checkAcrId(id)}.json`);
    if (!existsSync(path))
        throw new Error(`No vendor VPAT report "${id}" in ${dir}.`);
    return JSON.parse(readFileSync(path, "utf8"));
}
