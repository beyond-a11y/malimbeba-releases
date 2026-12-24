import { z } from "zod";
import { classifyTarget, runAxeAudit } from "../engine/axe.js";
import { createAuditEvidence, saveAuditEvidence } from "../engine/evidence.js";
import { maskForSignedIn } from "../engine/signin.js";
import { buildReport, reportToMarkdown } from "../engine/report.js";
import { applyStandardsToRun } from "../rules/en301549.js";
import { parseStandards } from "../rules/standards.js";
import { standardsArgs } from "./standardsArgs.js";
const InputSchema = z
    .object({
    url: z.string().min(1).describe("The http(s) URL to audit."),
    scope: z
        .enum(["auto", "external", "internal"])
        .default("auto")
        .describe("'external' = public-facing site (WCAG 2.2 Level A and AA). 'internal' = intranet/localhost/repo preview — additionally checks rendered widgets against their source pattern contracts. 'auto' classifies by hostname (loopback, RFC1918, .local/.internal/.test, single-label hosts are internal)."),
    source_pattern: z
        .string()
        .optional()
        .describe("Provenance of the source pattern for internal audits: design-system URL, package@version, or repo@SHA. Recorded against any pattern gaps found."),
    ...standardsArgs,
    response_format: z.enum(["markdown", "json"]).default("markdown"),
})
    .strict();
export function registerAxeAuditTool(server) {
    server.registerTool("a11y_audit_axe", {
        title: "Audit a URL with axe-core against WCAG 2.2 Level A and AA",
        description: `Run a full axe-core accessibility scan in a real browser (Playwright) against WCAG 2.2 Levels A and AA, and return a structured report.

Also checks document structure — heading hierarchy (no skipped levels, no empty headings, covers role="heading"/aria-level custom headings too) and landmark regions (exactly one main, no duplicate/unlabeled landmarks, page has an h1, all content inside a landmark). These are axe-core rules tagged "best-practice" rather than a specific WCAG success criterion, so they're reported without a WCAG citation — real findings, just not ones a specific SC number backs.

Also runs Malimbe's rendered checks, which axe does not do: WCAG 1.4.10 reflow (320 CSS px wide, or 256 CSS px tall for content laid out to scroll horizontally), 1.4.11 non-text contrast (form-field and custom checkbox/radio boundaries, focus indicators and icon-only controls measured from screenshots, selected states compared with an unselected neighbour) and 2.4.7 focus visible. Nothing on the page is clicked.

Report includes: scan metadata, violation totals (types and element instances), a breakdown BY SEVERITY (critical/serious/moderate/minor), a breakdown BY WCAG SUCCESS CRITERION, and a task-confidence rating estimating whether a user can navigate the page and complete basic tasks.

External vs internal:
  - external (public-facing): scanned against WCAG 2.2 Level A and AA.
  - internal (intranet, localhost, repo preview): scanned against WCAG 2.2 Level A and AA AND checked for source-pattern conformance — whether rendered widgets honour the ARIA contract of the pattern they claim (dialog, tabs, menu button, tooltip, combobox, listbox, grid, tree view, tree grid). Covers the pattern-declaring element's own attributes plus, for tabs/menu button/tooltip, the related child or trigger element the contract actually lives on — see AUDIT-COVERAGE.md for exact scope. Pass source_pattern to record which design-system artifact they were checked against.

Requires a headless browser. Returns a clear error if Playwright/Chromium is unavailable rather than silently degrading.

Args:
  - url (string), scope ('auto'|'external'|'internal'), source_pattern (string, optional), response_format ('markdown'|'json').
  - wcag (boolean, default true) and en_301_549 ('off'|'4.1.1'|'3.2.1', default 'off'): the standards to report against. With EN 301 549, each finding and criterion names its clause, and the report lists the clauses Malimbe has no check for; with wcag false, only findings with a clause in that edition are kept, and the number left out is stated.

Also reports what the page is built on (CMS, framework, component libraries, overlays, third-party scripts) with evidence, and where each fix has to happen. When a failing element sits inside a detected widget or platform control, its rule entries carry an origin.

Returns (json): { url, scope, standard, engine, scannedAt, totals, bySeverity, byCriterion, patternGaps, confidence: { band, score, rationale, blockers, basis }, stack: { detections, unknowns }, review: [{ ruleId, criterion, title, selector, snippet, detail, check }], humanChecks: [{ criterion, name, level, automated, check }] }. The report ends with "Needs a human check": review items found on the page and the WCAG criteria a person must still pass or fail; they are never counted as passes.`,
        inputSchema: InputSchema.shape,
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, async (args) => {
        const { url, scope, source_pattern, response_format, wcag, en_301_549 } = InputSchema.parse(args);
        const standards = parseStandards({ wcag, en_301_549 });
        const resolvedScope = scope === "auto" ? classifyTarget(url) : scope;
        const raw = await runAxeAudit(url, {
            scope: resolvedScope,
            // This tool audits a real, complete page — explicit, not relying on
            // runAxeAudit's own default (which defaults to the component-safe,
            // reduced rule set as of the "Polish release defaults" pass, since
            // most callers of the bare engine function are NOT full-page
            // audits). Omitting this here would silently drop
            // page-has-heading-one/landmark-one-main/region etc. from THE
            // audit of record for every real page — a real regression once
            // reproduced, not a hypothetical.
            pageContext: true,
            ...(source_pattern ? { sourcePattern: source_pattern } : {}),
        });
        const run = applyStandardsToRun(raw, standards);
        if (run.error) {
            return {
                content: [{ type: "text", text: `Could not audit ${url}: ${run.error}` }],
                structuredContent: { url, scope: resolvedScope, ok: false, error: run.error },
            };
        }
        // Signed in, the evidence file is masked like the result: it stays on disk after the sign-in ends.
        const report = maskForSignedIn(buildReport(run));
        const evidence = createAuditEvidence(report, maskForSignedIn(run), { kind: "deployed", ref: maskForSignedIn(url) });
        const saved = saveAuditEvidence(evidence);
        // Say plainly when the audited page is not on the site that was asked for.
        const landedNote = run.offSite
            ? `> **Redirected off-site:** ${url} landed on ${run.finalUrl} (${run.offSite}). These results describe that page, not ${new URL(url).hostname}.\n\n`
            : run.finalUrl ? `Resolved to ${run.finalUrl}.\n\n` : "";
        const withEvidence = { ...report, ...(run.finalUrl ? { finalUrl: run.finalUrl } : {}), ...(run.offSite ? { offSite: run.offSite } : {}), evidence: saved.evidence };
        const structured = withEvidence;
        if (response_format === "json") {
            return {
                content: [{ type: "text", text: JSON.stringify(withEvidence, null, 2) }],
                structuredContent: structured,
            };
        }
        return {
            content: [{ type: "text", text: `${landedNote}${reportToMarkdown(report)}\n\n${saved.markdown}` }],
            structuredContent: structured,
        };
    });
}
