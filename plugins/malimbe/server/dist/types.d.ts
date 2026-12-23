import type { EnRow, StandardsInfo } from "./rules/en301549.js";
export type Impact = "critical" | "serious" | "moderate" | "minor";
export type WcagLevel = "A" | "AA" | "AAA";
/** A single machine-checkable accessibility rule. */
export interface Rule {
    /** Stable slug, e.g. "img-alt". Used as the finding id and in dedup rules. */
    id: string;
    /** One-line human summary of what the rule enforces. */
    title: string;
    /** WCAG Success Criteria this rule maps to, e.g. ["1.1.1"]. */
    wcag: string[];
    level: WcagLevel;
    impact: Impact;
    /** Short remediation guidance shown with every finding. */
    fix: string;
}
/** A concrete violation found in a document. */
export interface Finding {
    ruleId: string;
    title: string;
    wcag: string[];
    level: WcagLevel;
    impact: Impact;
    fix: string;
    /** The offending element, serialized to a short opening-tag snippet. */
    selector: string;
    snippet: string;
    detail: string;
    /** EN 301 549 clauses for `wcag`, when the audit reports against EN 301 549. */
    en?: string[];
}
/**
 * Something on the page a person has to judge: the scan found it but cannot
 * decide pass or fail from code (owner rule: items that need a human eye are
 * marked as such in every report, never dropped or counted as passes).
 */
export interface ReviewItem {
    ruleId: string;
    /** WCAG success criterion, e.g. "1.4.11". */
    criterion: string;
    title: string;
    /** "document" for a page-level item. */
    selector: string;
    snippet: string;
    /** What the scan found. */
    detail: string;
    /** What the person has to look at to decide. */
    check: string;
}
/** What a rendered page contains, so the human-check list names only criteria that apply. */
export interface PageFacts {
    /** False when no browser rendered the page: the rendered checks did not run. */
    rendered: boolean;
    media: boolean;
    forms: boolean;
    passwordField: boolean;
    /** Images and other graphics that may carry meaning (not inside controls). */
    graphics: number;
}
/** A WCAG criterion this scan cannot fully decide, and what a person must check. */
export interface HumanCheck {
    criterion: string;
    name: string;
    level: WcagLevel;
    /** What this scan (or another Malimbe tool) checked automatically, if anything. */
    automated: string;
    /** What a person must check. */
    check: string;
    /** The EN 301 549 clause for this criterion, when the audit reports against EN 301 549. */
    en?: string;
}
export interface AuditSummary {
    total: number;
    byImpact: Record<Impact, number>;
    rulesChecked: number;
    passed: boolean;
}
export interface AuditResult {
    summary: AuditSummary;
    findings: Finding[];
    /** Items on this page a person has to judge. */
    review?: ReviewItem[];
    /** Criteria this scan cannot fully decide, for this page. */
    humanChecks?: HumanCheck[];
    /** What the rendered page contains (browser mode), used to pick the human checks. */
    facts?: PageFacts;
    /** axe-core run on the rendered page (browser mode): version, rules run, rules it could not decide. */
    axe?: {
        version?: string;
        rulesRun: number;
        incomplete: number;
    };
    /** The standards reported against, when EN 301 549 is one of them. */
    standards?: StandardsInfo;
    /** EN 301 549 clauses Malimbe has no check for: a person assesses them. */
    enClauses?: EnRow[];
}
/** Keyboard interaction contract for a component pattern. */
export interface KeyboardInteraction {
    key: string;
    action: string;
}
/** An accessible-pattern spec used to guide generation. */
export interface ComponentGuidance {
    component: string;
    /** WAI-ARIA role(s) the root/children should expose. */
    roles: string[];
    /** Required or recommended aria-* attributes. */
    aria: string[];
    keyboard: KeyboardInteraction[];
    /** Focus-management requirements (e.g. focus trap, return focus). */
    focus: string[];
    wcag: string[];
    /** Common mistakes to steer generation away from. */
    pitfalls: string[];
}
