import { type AxeViolation } from "./axe.js";
import type { Finding, ReviewItem } from "../types.js";
/** What axe-core did on a rendered page, for the report header. */
export interface AxeSummary {
    version?: string;
    /** Rules axe ran: with violations, passes, needing review, or not applicable. */
    rulesRun: number;
    /** Rules axe could not decide on this page (it reports them as "incomplete"). */
    incomplete: number;
}
export interface AxeRenderOutcome {
    findings: Finding[];
    axe?: AxeSummary;
    /** Set when axe could not run: says so in the report instead of passing silently. */
    review?: ReviewItem;
}
/** axe violations as Malimbe findings: one per element, the same shape as the static and rendered rules. */
export declare function axeViolationsToFindings(violations: readonly AxeViolation[]): Finding[];
/**
 * Inject axe-core into a rendered page and run it with the options of
 * record (the same as a11y_audit_axe, whole-page rules included). Runs
 * before the rendered checks, which move focus and resize the viewport.
 */
export declare function runAxeForRender(page: any): Promise<AxeRenderOutcome>;
