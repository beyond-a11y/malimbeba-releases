import type { AuditResult, HumanCheck, PageFacts } from "../types.js";
import type { AxeRunResult } from "../engine/axe.js";
import { type EnRow } from "./en301549Data.js";
import { type EnEdition, type Standards } from "./standards.js";
export type { EnRow } from "./en301549Data.js";
/** What a report says about the standards it used. */
export interface StandardsInfo {
    label: string;
    wcag: boolean;
    en?: {
        edition: EnEdition;
        document: string;
        url: string;
        tables: string[];
    };
    /** Findings left out because none of their WCAG criteria has a clause in the chosen edition (EN only). */
    leftOut: number;
    /** Review items left out for the same reason. */
    reviewLeftOut: number;
}
/** "2 violation type(s) and 1 review item(s) left out: …", or "" when nothing was. */
export declare function leftOutText(std: StandardsInfo, noun?: string): string;
/** The EN 301 549 clause that takes its requirement from this WCAG criterion, e.g. "1.4.3" → "9.1.4.3". */
export declare function enClauseFor(criterion: string, edition: EnEdition): string | undefined;
/** The clauses for a list of WCAG criteria, in order, without gaps. */
export declare function enClausesFor(criteria: readonly string[], edition: EnEdition): string[];
/**
 * Whether a finding belongs in the report. With WCAG chosen, every finding does. EN only: a finding
 * stays if one of its criteria has a clause in the edition; one tied to no criterion (axe-core's
 * best practices) stays as before, marked as best practice.
 */
export declare function inScope(criteria: readonly string[], s: Standards): boolean;
export declare function standardsInfo(s: Standards, leftOut?: number, reviewLeftOut?: number): StandardsInfo;
/** Clauses Malimbe has no check for: every row of the edition's tables that no WCAG check covers. Chapter 7 (video) only where the page may have media. */
export declare function enUncheckedClauses(edition: EnEdition, facts?: PageFacts): EnRow[];
/** The WCAG criteria a person must check, limited to the edition's clauses when WCAG is not chosen, each naming its clause. */
export declare function humanChecksForStandards(facts: PageFacts | undefined, s: Standards): HumanCheck[];
/**
 * A browser run (a11y_audit_axe, the UI's page audit) reported against the chosen standards, before
 * buildReport. WCAG only leaves it exactly as it was. Needs `run.facts` to name only the checks that
 * apply; without them it lists every one, as for an unknown page.
 */
export declare function applyStandardsToRun(run: AxeRunResult, s: Standards): AxeRunResult;
/**
 * An AuditResult (a11y_audit_url, each crawl page) reported against the chosen standards. WCAG only
 * leaves it exactly as it was.
 */
export declare function applyStandardsToResult(result: AuditResult, s: Standards): AuditResult;
