import type { AuditResult, Finding, PageFacts, ReviewItem } from "../types.js";
import type { AxeSummary } from "./axeFindings.js";
import { type RenderMode } from "./render.js";
import { type StackEvidence, type StackReport } from "./stack.js";
export interface FetchResult {
    url: string;
    finalUrl: string;
    status: number;
    ok: boolean;
    html: string;
    error?: string;
    /** Allowlisted product headers of the final response (see stack.ts). */
    headers?: Record<string, string>;
    /** Set-Cookie header values; callers keep cookie NAMES only. */
    setCookies?: string[];
}
/** The static fetch reads at most this much of a page; real pages are far smaller. */
export declare const MAX_PAGE_BYTES: number;
/** Fetch a URL and return its HTML (only for http/https, HTML content types). */
export declare function fetchHtml(url: string, timeoutMs?: number): Promise<FetchResult>;
/** Extract same-origin, http(s), de-duplicated page links from a document. */
export declare function sameOriginLinks(html: string, baseUrl: string): string[];
export interface CrawlPage {
    url: string;
    status: number;
    ok: boolean;
    error?: string;
    renderMode?: RenderMode;
    result?: AuditResult;
    /** Detected stack for this page (same load as its audit). */
    stack?: StackReport;
    /** Where the page actually landed, when a redirect moved it. */
    finalUrl?: string;
}
export type RenderPreference = "auto" | "browser" | "static";
export interface ObtainedPage {
    html: string;
    mode: RenderMode;
    status: number;
    ok: boolean;
    finalUrl: string;
    error?: string;
    /** Findings from the rendered checks (browser mode). */
    runtime: Finding[];
    /** axe-core findings on the rendered page (browser mode). */
    axeFindings?: Finding[];
    /** What axe-core ran (browser mode); absent when it did not run. */
    axe?: AxeSummary;
    /** What the rendered checks found but a person has to judge (browser mode). */
    review?: ReviewItem[];
    facts?: PageFacts;
    degradedReason?: string;
    stackEvidence?: StackEvidence;
}
/** Said in every static-mode report: which checks need a rendered page and did not run. */
export declare const RENDERED_CHECKS_NOT_RUN: ReviewItem;
/**
 * Add the rendered checks' results to a static-rules audit of the same page:
 * findings (with the summary recounted), review items, and the page facts.
 * In static mode a review item says the rendered checks did not run.
 * withHumanChecks: also attach the per-criterion human-check list (single
 * page reports; a crawl lists it once for the whole crawl).
 */
export declare function addRenderedResults(result: AuditResult, page: ObtainedPage, withHumanChecks: boolean, ruleIds?: readonly string[]): AuditResult;
/**
 * Obtain a page's markup, optionally via a headless browser so that
 * JS-rendered content and shadow DOM are visible.
 * Always reports which mode actually produced the markup.
 */
export declare function obtainHtml(url: string, render: RenderPreference): Promise<ObtainedPage>;
/**
 * Breadth-first crawl of same-origin pages starting at startUrl, auditing each.
 * @param maxPages Requested page cap (clamped to 1..20).
 * @param listed Pages to audit after startUrl instead of following links. Signed in, links are
 *   never followed (they could be "Log out" or "Delete account"): only startUrl and these.
 */
export declare function crawlAudit(startUrl: string, maxPages: number, ruleIds?: string[], render?: RenderPreference, listed?: readonly string[]): Promise<CrawlPage[]>;
