import { z } from "zod";
import { crawlAudit } from "../engine/fetch.js";
import { aggregateCrawl, crawlToMarkdown, crawlHumanCheckMarkdown } from "../format.js";
import { mergeFacts } from "../rules/wcagCoverage.js";
import { applyStandardsToResult, crawlChapter7, enClausesToAssess, functionalPerformanceStatements, humanChecksForStandards, leftOutText, standardsInfo } from "../rules/en301549.js";
import { parseStandards, WCAG_ONLY } from "../rules/standards.js";
import { standardsArgs } from "./standardsArgs.js";
import { RULES } from "../rules/wcag-rules.js";
import { crawlStackToMarkdown, summarizeCrawlStacks } from "../engine/stack.js";
const InputSchema = z
    .object({
    url: z.string().min(1).describe("The starting http(s) URL to crawl from."),
    max_pages: z
        .number()
        .int()
        .min(1)
        .max(20)
        .default(20)
        .describe("Maximum pages to audit (1-20). Same-origin links are followed breadth-first."),
    render: z
        .enum(["auto", "browser", "static"])
        .default("auto")
        .describe("Render mode for every page: 'browser' (JS-rendered DOM + shadow DOM), 'static' (delivered HTML), or 'auto' (browser when available, else static). Each page reports the mode used."),
    rule_ids: z
        .array(z.string())
        .optional()
        .describe(`Optional subset of rules. Available: ${RULES.map((r) => r.id).join(", ")}.`),
    urls: z
        .array(z.string().min(1))
        .max(19)
        .optional()
        .describe("Pages to audit after url, instead of following links. Signed in, links are never followed: only url and these are audited."),
    ...standardsArgs,
    response_format: z.enum(["markdown", "json"]).default("markdown"),
})
    .strict();
/** A crawl, audited and aggregated as a11y_crawl_audit does. */
export async function runCrawlAudit(url, maxPages, render, ruleIds, standards = WCAG_ONLY, urls) {
    const crawled = await crawlAudit(url, maxPages, ruleIds, render, urls);
    const pages = standards.en ? crawled.map((p) => (p.ok && p.result ? { ...p, result: applyStandardsToResult(p.result, standards) } : p)) : crawled;
    const aggregate = aggregateCrawl(pages, maxPages);
    const stack = summarizeCrawlStacks(pages);
    const facts = mergeFacts(pages.filter((p) => p.ok && p.result).map((p) => p.result.facts));
    const humanChecks = humanChecksForStandards(facts, standards);
    const sum = (key) => pages.reduce((n, p) => n + (p.result?.standards?.[key] ?? 0), 0);
    const info = standards.en ? standardsInfo(standards, sum("leftOut"), sum("reviewLeftOut")) : undefined;
    const chapter7 = standards.en ? crawlChapter7(pages) : undefined;
    const enClauses = standards.en ? enClausesToAssess(standards.en, facts, chapter7) : undefined;
    const functionalPerformance = standards.en ? functionalPerformanceStatements(standards.en) : undefined;
    const payload = { start: url, aggregate, stack, humanChecks, ...(info ? { standards: info, enClauses, chapter7, functionalPerformance } : {}), pages: pages.map(({ stack: _s, ...rest }) => rest) };
    const standardsLine = info ? `Standards: ${info.label}. ${leftOutText(info, "issue(s) across the pages")}`.trimEnd() : "";
    const markdown = [crawlToMarkdown(url, pages, aggregate, info), standardsLine, crawlStackToMarkdown(stack), crawlHumanCheckMarkdown(pages, humanChecks, info, enClauses, chapter7, functionalPerformance)].filter(Boolean).join("\n\n");
    return { payload, markdown };
}
export function registerCrawlAuditTool(server) {
    server.registerTool("a11y_crawl_audit", {
        title: "Crawl and audit a site (up to 20 pages)",
        description: `Crawl same-origin pages breadth-first from a starting URL and audit each one against WCAG 2.2 Level A and AA, then aggregate the results into a single site-level report with a verdict: BLOCKED (critical defects), INCOMPLETE (no criticals, but one or more pages could not be audited, or axe-core did not run on every page — never treat as a pass), or PASS. Runs inside the agent's session — no external service.

Use this to audit a whole flow or section of a site at once instead of page by page.

Scope: follows only same-origin <a href> links, up to max_pages (hard cap 20). With render='browser'/'auto' each page is rendered in a headless browser (JS-built content and shadow DOM included) and audited exactly as a11y_audit_url does: axe-core with the same rules as a11y_audit_axe, Malimbe's static rules and its rendered checks (reflow, non-text contrast, focus, target size). With 'static' only delivered HTML is read with Malimbe's static rules, and the verdict cannot be PASS. Every page reports its renderMode; the summary says how many pages axe-core ran on. A clean result is necessary, not sufficient.

Args:
  - url (string): starting page.
  - max_pages (1-20, default 20): page cap.
  - urls (string[], optional): pages to audit after url instead of following links.
  - rule_ids (string[], optional): restrict to specific rules.
  - wcag (boolean, default true) and en_301_549 ('off'|'4.1.1'|'3.2.1', default 'off'): the standards to report against, as in a11y_audit_url; the crawl adds standards and enClauses once.
  - response_format ('markdown'|'json'): default 'markdown'.

Also reports what the site is built on (platform, framework, widgets, overlays), detected once per origin from the same page loads, plus any path whose stack differs (for example, a React app under one path of a CMS site).

Every report ends with "Needs a human check": items the rendered checks found but cannot judge (per page), then the WCAG criteria a person must check on these pages.

Returns (json): { start, humanChecks: [{ criterion, name, level, automated, check }], aggregate: { pagesAudited, pagesFailed, pagesWithAxe, totalFindings, byImpact, pagesWithCritical, topRules, verdict }, stack: { origins: [{ origin, stack }], differingPages: [{ url, stack }] }, pages: [{ url, status, ok, error?, result? }] }.`,
        inputSchema: InputSchema.shape,
        annotations: { readOnlyHint: true, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, async (args) => {
        const { url, max_pages, rule_ids, response_format, render, wcag, en_301_549, urls } = InputSchema.parse(args);
        const standards = parseStandards({ wcag, en_301_549 });
        const run = await runCrawlAudit(url, max_pages, render, rule_ids, standards, urls);
        return {
            content: [{ type: "text", text: response_format === "json" ? JSON.stringify(run.payload, null, 2) : run.markdown }],
            structuredContent: run.payload,
        };
    });
}
