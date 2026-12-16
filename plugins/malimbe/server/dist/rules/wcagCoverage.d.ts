import type { HumanCheck, PageFacts, WcagLevel } from "../types.js";
/**
 * Every WCAG 2.2 Level A and AA success criterion (55; 4.1.1 Parsing is
 * obsolete in 2.2), with what Malimbe checks automatically and what a
 * person still has to judge. No criterion is fully decided by automation,
 * so every one has a human check; `when` limits the list to criteria that
 * apply to the page (no captions question on a page without media).
 *
 * Keep `automated` true to the code: it is shown to users as what ran.
 */
type When = "always" | "media" | "forms" | "auth";
interface Coverage {
    criterion: string;
    name: string;
    level: WcagLevel;
    when: When;
    automated: string;
    check: string;
}
export declare const WCAG_COVERAGE: readonly Coverage[];
/**
 * The criteria a person must still check on this page. Without facts (no
 * browser rendered the page) relevance is unknown, so every criterion is listed.
 */
export declare function humanChecksFor(facts: PageFacts | undefined): HumanCheck[];
/** Merge facts from several pages (a crawl): a criterion applies if it applies anywhere. */
export declare function mergeFacts(all: ReadonlyArray<PageFacts | undefined>): PageFacts | undefined;
/** Link to the W3C Understanding document for a criterion. */
export declare function understandingUrl(criterion: string): string;
export {};
