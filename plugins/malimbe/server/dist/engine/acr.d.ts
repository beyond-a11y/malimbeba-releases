import type { Finding, PageFacts, ReviewItem } from "../types.js";
/**
 * Accessibility Conformance Report (VPAT 2.5, WCAG edition): decide each criterion's
 * conformance level from the evidence the remark is written from, so the level and its
 * Remarks and Explanations can never disagree (owner, 2026-12-15: "The Conformance Level
 * should be drawn from the Remarks and Explanations").
 *
 * The rules, in order (VPAT 2.5 definitions):
 *  1. A WCAG failure on most of the pages -> Does Not Support ("the majority of product
 *     functionality does not meet the criterion"); on fewer -> Partially Supports. Pages
 *     stand in for functionality: each page is one template.
 *  2. The criterion only concerns forms or sign-in, and Malimbe rendered every page and found
 *     none -> Not Applicable. Media criteria never become Not Applicable automatically: a video
 *     player that loads after a click is not seen at load, so they stay Not Evaluated.
 *  3. No Malimbe check covers it, or a covering check did not run on every page -> Not
 *     Evaluated. (VPAT 2.5 keeps that term for AAA, so in an A/AA report it marks a row the
 *     manual pass must still decide.)
 *  4. Otherwise -> Supports: no known defects from the checks that cover it.
 * Review prompts (heuristic flags a person must judge) never lower a level; they are listed.
 * A reviewer can replace any level with a stated reason; the automatic level stays on record.
 *
 * Automation never proves a criterion (wcagCoverage.ts lists the human check for every one),
 * so a row decided only by these rules says so: basis "automated" until a reviewer decides it.
 */
export declare const ACR_LEVELS: readonly ["Supports", "Partially Supports", "Does Not Support", "Not Applicable", "Not Evaluated"];
export type AcrLevel = (typeof ACR_LEVELS)[number];
/** Findings that flag something for a person to judge, not a failure (each says so in its own text). */
export declare const REVIEW_ONLY_RULES: ReadonlySet<string>;
export interface AcrPageEvidence {
    /** Short page name used in remarks, e.g. "homepage". */
    name: string;
    url: string;
    /** a11y_audit_url in browser mode: axe-core, Malimbe's own rules and the rendered checks. */
    audit?: {
        findings: Finding[];
        review?: ReviewItem[];
        facts?: PageFacts;
        axe?: {
            version?: string;
        };
    };
    keyboard?: {
        findings: Finding[];
        incomplete: boolean;
        expectedCount: number;
        reachedCount: number;
    };
    readingOrder?: {
        findings: Finding[];
    };
    statusMessages?: {
        findings: Finding[];
    };
}
export interface AcrOverride {
    level: AcrLevel;
    /** Why the reviewer decided differently, or what they checked. Required. */
    reason: string;
    reviewer?: string;
    /** ISO date or date-time. */
    at?: string;
}
export type AcrBasis = "automated" | "reviewer" | "standard";
export interface AcrRow {
    criterion: string;
    name: string;
    wcagLevel: "A" | "AA";
    conformance: AcrLevel;
    automaticLevel: AcrLevel;
    basis: AcrBasis;
    /** Plain text; rule ids are wrapped in backticks for the renderer. */
    remarks: string;
    override?: AcrOverride;
}
export interface AcrDecision {
    rows: AcrRow[];
    summary: {
        byLevel: Record<AcrLevel, number>;
        automatedOnly: number;
        reviewed: number;
        standard: number;
        pages: number;
    };
}
/** Decide every row of a VPAT 2.5 WCAG 2.2 A/AA report from per-page Malimbe evidence. */
export declare function decideAcr(input: {
    pages: readonly AcrPageEvidence[];
    overrides?: Readonly<Record<string, AcrOverride>>;
}): AcrDecision;
