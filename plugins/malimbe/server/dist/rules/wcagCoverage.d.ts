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
export type When = "always" | "media" | "forms" | "auth";
export interface Coverage {
    criterion: string;
    name: string;
    level: WcagLevel;
    when: When;
    automated: string;
    check: string;
}
export declare const WCAG_COVERAGE: readonly Coverage[];
/**
 * The Malimbe checks that must have run on a page before a clean result
 * counts for a criterion (an ACR's "Supports"). Agrees with `automated` above:
 * "Nothing." means no checks (test/acr.test.js keeps the two in step).
 *   axe       - axe-core in the browser, inside a11y_audit_url
 *   rendered  - the browser-mode rendered checks, inside a11y_audit_url
 *   keyboard  - a11y_audit_keyboard (Tab walk)
 *   readingOrder, statusMessages - their own tools
 *   consistency - a11y_consistency_check (component library only, never per page)
 */
export type CheckKind = "axe" | "rendered" | "keyboard" | "readingOrder" | "statusMessages" | "consistency";
export declare const CHECKS_BY_CRITERION: Readonly<Record<string, readonly CheckKind[]>>;
/** The coverage entry for a criterion, or undefined for one not in WCAG 2.2 A/AA. */
export declare function coverageFor(criterion: string): Coverage | undefined;
/**
 * The criteria a person must still check on this page. Without facts (no
 * browser rendered the page) relevance is unknown, so every criterion is listed.
 */
export declare function humanChecksFor(facts: PageFacts | undefined): HumanCheck[];
/** Merge facts from several pages (a crawl): a criterion applies if it applies anywhere. */
export declare function mergeFacts(all: ReadonlyArray<PageFacts | undefined>): PageFacts | undefined;
/** Link to the W3C Understanding document for a criterion. */
export declare function understandingUrl(criterion: string): string;
