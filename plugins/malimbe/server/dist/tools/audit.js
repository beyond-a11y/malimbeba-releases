import { z } from "zod";
import { auditHtml } from "../engine/audit.js";
import { auditToMarkdown } from "../format.js";
import { RENDERED_CHECKS_NOT_RUN } from "../engine/fetch.js";
import { humanChecksFor } from "../rules/wcagCoverage.js";
import { RULES } from "../rules/wcag-rules.js";
import { applyStandardsToResult } from "../rules/en301549.js";
import { parseStandards, WCAG_ONLY } from "../rules/standards.js";
import { standardsArgs } from "./standardsArgs.js";
const InputSchema = z
    .object({
    html: z
        .string()
        .min(1, "Provide the HTML markup to audit.")
        .describe("The HTML document or fragment to audit."),
    rule_ids: z
        .array(z.string())
        .optional()
        .describe(`Optional subset of rule ids. Available: ${RULES.map((r) => r.id).join(", ")}.`),
    ...standardsArgs,
    response_format: z
        .enum(["markdown", "json"])
        .default("markdown")
        .describe("Output format: 'markdown' for a readable report or 'json' for structured findings."),
})
    .strict();
/** Markup, audited as a11y_audit_html does. */
export function runHtmlAudit(html, ruleIds, standards = WCAG_ONLY) {
    // Static analysis: say the rendered checks did not run, and list every
    // criterion a person must check (what the page contains is unknown).
    return applyStandardsToResult({ ...auditHtml(html, ruleIds), review: [RENDERED_CHECKS_NOT_RUN], humanChecks: humanChecksFor(undefined) }, standards);
}
export function registerAuditTool(server) {
    server.registerTool("a11y_audit_html", {
        title: "Audit HTML for accessibility",
        description: `Audit an HTML document or fragment against a WCAG 2.2 A/AA static ruleset and return violations with success-criteria references and concrete fixes.

Use this to TEST existing UI (a component's rendered output, a page's source, or generated markup) before shipping.

Args:
  - html (string): the markup to audit.
  - rule_ids (string[], optional): restrict to specific rules; omit to run all.
  - wcag (boolean, default true) and en_301_549 ('off' | '4.1.1' | '3.2.1', default 'off'): the standards to report against, as in a11y_audit_url.
  - response_format ('markdown' | 'json'): default 'markdown'.

Returns (json): { summary: { total, byImpact, rulesChecked, passed }, findings: [{ ruleId, title, wcag, level, impact, selector, snippet, detail, fix }], review: [{ ruleId, criterion, title, selector, snippet, detail, check }], humanChecks: [{ criterion, name, level, automated, check }] }. review and humanChecks are what a person must pass or fail: they are never counted as passes.

Scope: this is static analysis. It catches missing names, labels, roles, structure, and inline-color contrast, but cannot see computed styles, runtime state, or actual screen-reader output. A clean result is necessary, not sufficient.`,
        inputSchema: InputSchema.shape,
        annotations: {
            readOnlyHint: true,
            destructiveHint: false,
            idempotentHint: true,
            openWorldHint: false,
        },
    }, async (args) => {
        const { html, rule_ids, response_format, wcag, en_301_549 } = InputSchema.parse(args);
        const result = runHtmlAudit(html, rule_ids, parseStandards({ wcag, en_301_549 }));
        const structured = result;
        if (response_format === "json") {
            return {
                content: [{ type: "text", text: JSON.stringify(result, null, 2) }],
                structuredContent: structured,
            };
        }
        return {
            content: [{ type: "text", text: auditToMarkdown(result) }],
            structuredContent: structured,
        };
    });
}
