import type { AuditResult, ComponentGuidance, HumanCheck, ReviewItem } from "./types.js";
import { type EnRow, type StandardsInfo } from "./rules/en301549.js";
/**
 * `reserve` raises the effective budget above CHARACTER_LIMIT for callers
 * that deliberately embedded a large, already-size-gated blob (e.g. a
 * screenshot data: URI up to MAX_INLINE_IMAGE_DATA_URI_LENGTH) \u2014 without it,
 * clamp's default 20,000-char budget would slice through the base64 partway
 * in, both corrupting the image into a broken data: URI and discarding
 * everything after it (the rest of the prompt). Ordinary text-only callers
 * pass no `reserve` and keep the original behavior exactly.
 */
export declare function clamp(text: string, reserve?: number): string;
import type { CrawlPage } from "./engine/fetch.js";
import type { Impact } from "./types.js";
export declare function urlAuditToMarkdown(url: string, finalUrl: string, result: AuditResult): string;
export interface CrawlAggregate {
    pagesRequested: number;
    pagesVisited: number;
    pagesAudited: number;
    pagesFailed: number;
    totalFindings: number;
    byImpact: Record<Impact, number>;
    pagesWithCritical: string[];
    topRules: CrawlRule[];
    /** Every rule that found something, most common first, with its criteria (topRules is the first eight). */
    byRule: CrawlRule[];
    /** Audited pages on which axe-core ran (browser mode). */
    pagesWithAxe: number;
    /** BLOCKED: critical defects found. INCOMPLETE: no criticals among the pages
     *  audited, but some or all pages could not be audited, so the crawl proves
     *  nothing about them, or axe-core did not run on every audited page.
     *  PASS: every visited page was audited with axe-core, none critical. */
    verdict: "PASS" | "BLOCKED" | "INCOMPLETE";
}
export interface CrawlRule {
    ruleId: string;
    title: string;
    count: number;
    wcag: string[];
    level: string;
    /** EN 301 549 clauses, when EN 301 549 is reported. */
    en?: string[];
}
export declare function aggregateCrawl(pages: CrawlPage[], requested: number): CrawlAggregate;
export declare function crawlToMarkdown(startUrl: string, pages: CrawlPage[], agg: CrawlAggregate, standards?: StandardsInfo): string;
/**
 * "Needs a human check": what the scan found on this page but cannot judge,
 * then every WCAG criterion that applies and what a person must check. Shown
 * in every report, so a clean automated result is never read as a pass.
 */
export declare function humanCheckMarkdown(review: readonly ReviewItem[] | undefined, checks: readonly HumanCheck[] | undefined, standards?: StandardsInfo, enClauses?: readonly EnRow[]): string;
/** The human-check section for a crawl: every page's review items (named by page), then the criteria once. */
export declare function crawlHumanCheckMarkdown(pages: CrawlPage[], checks: readonly HumanCheck[], standards?: StandardsInfo, enClauses?: readonly EnRow[]): string;
export declare function auditToMarkdown(result: AuditResult): string;
import type { GateResult } from "./engine/gate.js";
import type { ChecklistSection } from "./policy/policy.js";
export declare function checklistToMarkdown(sections: ChecklistSection[]): string;
export declare function gateToMarkdown(r: GateResult): string;
export declare function guidanceToMarkdown(g: ComponentGuidance): string;
