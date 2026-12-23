import type { Finding, PageFacts, ReviewItem } from "../types.js";
import { withTimeout } from "./timeout.js";
import { type AxeSummary } from "./axeFindings.js";
export { withTimeout };
import { type StackEvidence } from "./stack.js";
export type RenderMode = "browser" | "static";
export interface RenderResult {
    mode: RenderMode;
    /** Flattened HTML: shadow roots inlined so the ruleset can see web components. */
    html: string;
    /** Findings only obtainable from a live render (computed styles, geometry). */
    runtimeFindings: Finding[];
    /** What the rendered checks found but a person has to judge (browser mode). */
    review?: ReviewItem[];
    /** What the page contains, for the human-check list (browser mode). */
    facts?: PageFacts;
    /** axe-core's findings on the rendered page (browser mode), one per element. */
    axeFindings?: Finding[];
    /** What axe-core ran (browser mode); absent when it could not run. */
    axe?: AxeSummary;
    /** Why the browser was not used, when mode === "static". */
    degradedReason?: string;
    /** Platform/stack evidence from the same page load (browser mode only). */
    stackEvidence?: StackEvidence;
    /** HTTP status of the main document (browser mode). */
    status?: number;
    /** Where the browser actually landed after redirects (browser mode). */
    finalUrl?: string;
}
/** True when the browser ended up on a different site than requested (www. ignored). */
export declare function offSiteHost(requested: string, landed: string | undefined): string | null;
export declare function closeBrowser(): Promise<void>;
/**
 * Close the browser before the process dies of an uncaught exception or an
 * unhandled rejection, so no headless Chrome is left running. The error goes
 * to stderr (stdout is the MCP stream) and the process exits with code 1.
 * SIGINT, SIGTERM and stdin closing are handled where the server starts.
 */
export declare function installFatalHandlers(): void;
/** The headless browser's version string, or undefined when no browser is available. */
export declare function browserVersion(): Promise<string | undefined>;
/**
 * Print an HTML document (Malimbe's own, e.g. an ACR) to a tagged PDF. No network:
 * every request from the page is aborted. Returns false when no browser is available.
 * Chrome's tags alone fail PDF/UA-1, so finishTaggedPdf adds what they lack (XMP, a RoleMap, LBody,
 * link Contents, Artifact backgrounds); test/pdf-ua.test.js holds the result to veraPDF's PDF/UA-1 rules.
 */
export declare function htmlToPdf(html: string, path: string): Promise<boolean>;
/**
 * Render a URL in a headless browser and return its flattened DOM.
 * Resolves with mode "static" and a reason when no browser is available —
 * the caller must report which mode produced the result.
 */
export declare function renderPage(url: string, timeoutMs?: number): Promise<RenderResult | null>;
export interface RawPage {
    ok: boolean;
    page: any | null;
    error?: string;
    /** Headers of the main document response, when the navigation produced one. */
    responseHeaders?: Record<string, string> | null;
    /** HTTP status of the main document (200 when the navigation produced no response). */
    status?: number;
    /** Where the browser actually landed after redirects. */
    finalUrl?: string;
    close: () => Promise<void>;
}
/**
 * Open a live Playwright page for callers that need to execute in-page code
 * (e.g. injecting axe-core). The caller MUST call close().
 */
export declare function renderPageRaw(url: string, timeoutMs?: number, opts?: {
    settle?: boolean;
}): Promise<RawPage>;
