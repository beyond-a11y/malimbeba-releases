import { z } from "zod";
import { obtainHtml, addRenderedResults } from "../engine/fetch.js";
import { auditHtml } from "../engine/audit.js";
import { urlAuditToMarkdown } from "../format.js";
import { RULES } from "../rules/wcag-rules.js";
import { applyStandardsToResult } from "../rules/en301549.js";
import { parseStandards, WCAG_ONLY } from "../rules/standards.js";
import { standardsArgs } from "./standardsArgs.js";
const InputSchema = z
    .object({
    url: z.string().min(1).describe("The http(s) URL to fetch and audit."),
    render: z
        .enum(["auto", "browser", "static"])
        .default("auto")
        .describe("'browser' renders in a headless browser (sees JS-rendered DOM and shadow DOM); 'static' fetches delivered HTML only; 'auto' prefers the browser and falls back to static, always reporting which was used."),
    rule_ids: z
        .array(z.string())
        .optional()
        .describe(`Optional subset of rules. Available: ${RULES.map((r) => r.id).join(", ")}.`),
    ...standardsArgs,
    response_format: z.enum(["markdown", "json"]).default("markdown"),
})
    .strict();
/** One page, audited as a11y_audit_url does. */
export async function runUrlAudit(url, render, ruleIds, standards = WCAG_ONLY) {
    const fetched = await obtainHtml(url, render);
    if (!fetched.ok || !fetched.html) {
        return {
            ok: false,
            message: `Could not audit ${url}: ${fetched.error || "fetch failed"} (status ${fetched.status}).`,
            payload: { url, finalUrl: fetched.finalUrl, status: fetched.status, ok: false, error: fetched.error },
        };
    }
    const result = applyStandardsToResult(addRenderedResults(auditHtml(fetched.html, ruleIds), fetched, true, ruleIds), standards);
    if (ruleIds?.length)
        result.ruleIds = ruleIds;
    return {
        ok: true,
        markdown: urlAuditToMarkdown(url, fetched.finalUrl, result),
        payload: {
            url, finalUrl: fetched.finalUrl, status: fetched.status, ok: true,
            renderMode: fetched.mode,
            ...(fetched.degradedReason ? { degradedReason: fetched.degradedReason } : {}),
            result,
        },
    };
}
export function registerAuditUrlTool(server) {
    server.registerTool("a11y_audit_url", {
        title: "Audit a live URL for accessibility",
        description: `Audit a URL against WCAG 2.2 Level A and AA — no need to paste markup. Runs entirely inside the agent's session.

Scope: with render='browser' (or 'auto' when a browser is available) the page is rendered in a headless browser (JavaScript-built content and shadow DOM included) and audited by axe-core with the same rules as a11y_audit_axe, by Malimbe's own static rules (a defect both find is reported once, by axe), and by runtime-only checks (computed text contrast, focus indicators, 2.5.8 target size; 1.4.11 non-text contrast for form-field and custom checkbox/radio boundaries, focus indicators and icon-only controls measured from screenshots, and selected states compared with an unselected neighbour; 1.4.10 reflow at 320 CSS px wide, or 256 CSS px tall for pages laid out to scroll horizontally). Nothing on the page is clicked. Every report ends with "Needs a human check": what the scan found but a person must pass or fail, and the WCAG criteria that apply to the page; in static mode it also says axe-core and the rendered checks did not run. With render='static' it reads only the server-delivered HTML with Malimbe's static rules: no axe-core, partial for client-only SPAs and blind to web components. The response always names the renderMode and the engines actually used. A clean result is necessary, not sufficient.

Args:
  - url (string): the http(s) page to audit.
  - rule_ids (string[], optional): restrict to specific rules.
  - wcag (boolean, default true) and en_301_549 ('off'|'4.1.1'|'3.2.1', default 'off'): the standards to report against. With EN 301 549, findings carry en (their clauses) and the result adds standards and enClauses (the clauses Malimbe has no check for); with wcag false, only findings with a clause in that edition are kept, and the number left out is stated.
  - response_format ('markdown'|'json'): default 'markdown'.

Returns (json): { url, finalUrl, status, ok, renderMode, degradedReason?, error?, result?: { summary, findings, axe?: { version, rulesRun, incomplete }, review, humanChecks, facts } }. axe is absent when axe-core did not run. review and humanChecks are never counted as passes.`,
        inputSchema: InputSchema.shape,
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: true, openWorldHint: true },
    }, async (args) => {
        const { url, rule_ids, response_format, render, wcag, en_301_549 } = InputSchema.parse(args);
        const standards = parseStandards({ wcag, en_301_549 });
        const run = await runUrlAudit(url, render, rule_ids, standards);
        const text = run.ok && response_format !== "json" ? run.markdown : run.ok ? JSON.stringify(run.payload, null, 2) : run.message;
        return {
            content: [{ type: "text", text }],
            structuredContent: run.payload,
        };
    });
}
