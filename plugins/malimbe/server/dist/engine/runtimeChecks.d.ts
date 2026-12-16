import type { AxeViolation } from "./axe.js";
import type { Finding, PageFacts, ReviewItem } from "../types.js";
export interface RuntimeOutcome {
    /** Flattened HTML (shadow roots inlined), for the static ruleset. */
    html: string;
    findings: Finding[];
    /** What the checks found but a person has to judge. */
    reviews: ReviewItem[];
    facts: PageFacts;
}
/**
 * Every rendered check, in an order that keeps each one's view of the page
 * true: the in-page pass first (it reads the untouched page), then the
 * screenshot checks, then the checks that click (demo audits only), and
 * reflow last because it resizes the viewport.
 *
 * The in-page pass must succeed (its error is thrown to the caller). Any
 * later check that fails becomes a review item saying it did not run, so
 * a report never presents an unrun check as a pass.
 *
 * interactive: click custom checkboxes, radios and toggles to compare their
 * states. Only for the user's own code (a11y_audit_demo); never on a live site.
 */
export declare function runRuntimeChecks(page: any, opts?: {
    interactive?: boolean;
}): Promise<RuntimeOutcome>;
/** Runtime findings in the axe result shape, one entry per rule, for axe-based reports. */
export declare function runtimeToViolations(findings: readonly Finding[]): AxeViolation[];
