// EN 301 549 support: which clause each WCAG criterion is in, which findings an EN-only audit keeps,
// and the clauses Malimbe has no check for. Built from the standard's own Annex A tables
// (en301549Data.ts). Malimbe never decides a clause it has no check for: those are listed for a person.
import { EN_DATA } from "./en301549Data.js";
import { humanChecksFor, WCAG_COVERAGE } from "./wcagCoverage.js";
import { EN_DOCUMENT, standardsLabel } from "./standards.js";
/** "2 violation type(s) and 1 review item(s) left out: …", or "" when nothing was. */
export function leftOutText(std, noun = "violation type(s)") {
    const parts = [std.leftOut ? `${std.leftOut} ${noun}` : "", std.reviewLeftOut ? `${std.reviewLeftOut} review item(s)` : ""].filter(Boolean);
    if (!parts.length)
        return "";
    return `${parts.join(" and ")} left out: none of their WCAG criteria has a clause in ${std.en?.document}. Add WCAG to the standards to see them.`;
}
const SUCCESS_CRITERION = /^\d\.\d+\.\d+$/;
const clauseMaps = new Map();
function clauseMap(edition) {
    let m = clauseMaps.get(edition);
    if (!m) {
        m = new Map(EN_DATA[edition].rows.filter((r) => r.wcag).map((r) => [r.wcag, r.clause]));
        clauseMaps.set(edition, m);
    }
    return m;
}
/** The EN 301 549 clause that takes its requirement from this WCAG criterion, e.g. "1.4.3" → "9.1.4.3". */
export function enClauseFor(criterion, edition) {
    return clauseMap(edition).get(criterion);
}
/** The clauses for a list of WCAG criteria, in order, without gaps. */
export function enClausesFor(criteria, edition) {
    return criteria.map((c) => enClauseFor(c, edition)).filter((c) => Boolean(c));
}
/**
 * Whether a finding belongs in the report. With WCAG chosen, every finding does. EN only: a finding
 * stays if one of its criteria has a clause in the edition; one tied to no criterion (axe-core's
 * best practices) stays as before, marked as best practice.
 */
export function inScope(criteria, s) {
    if (s.wcag || !s.en)
        return true;
    const sc = criteria.filter((c) => SUCCESS_CRITERION.test(c));
    return sc.length === 0 || sc.some((c) => enClauseFor(c, s.en) !== undefined);
}
export function standardsInfo(s, leftOut = 0, reviewLeftOut = 0) {
    return {
        label: standardsLabel(s),
        wcag: s.wcag,
        ...(s.en
            ? { en: { edition: s.en, document: EN_DOCUMENT[s.en], url: EN_DATA[s.en].url, tables: EN_DATA[s.en].tables.map((t) => `Table ${t.id}: ${t.title}`) } }
            : {}),
        leftOut,
        reviewLeftOut,
    };
}
/** Clauses Malimbe has no check for: every row of the edition's tables that no WCAG check covers. Chapter 7 (video) only where the page may have media. */
export function enUncheckedClauses(edition, facts) {
    const covered = new Set(WCAG_COVERAGE.map((c) => c.criterion));
    return EN_DATA[edition].rows.filter((r) => !(r.wcag && covered.has(r.wcag)) && !(facts && !facts.media && r.clause.startsWith("7.")));
}
/** The WCAG criteria a person must check, limited to the edition's clauses when WCAG is not chosen, each naming its clause. */
export function humanChecksForStandards(facts, s) {
    const base = humanChecksFor(facts);
    if (!s.en)
        return base;
    return base
        .filter((c) => s.wcag || enClauseFor(c.criterion, s.en) !== undefined)
        .map((c) => {
        const en = enClauseFor(c.criterion, s.en);
        return en ? { ...c, en } : c;
    });
}
function withEn(f, edition) {
    if (!edition)
        return f;
    const en = enClausesFor(f.wcag, edition);
    return en.length ? { ...f, en } : f;
}
/**
 * A browser run (a11y_audit_axe, the UI's page audit) reported against the chosen standards, before
 * buildReport. WCAG only leaves it exactly as it was. Needs `run.facts` to name only the checks that
 * apply; without them it lists every one, as for an unknown page.
 */
export function applyStandardsToRun(run, s) {
    if (!s.en)
        return run;
    const violations = run.violations.filter((v) => inScope(v.criteria, s));
    const review = run.review?.filter((r) => inScope([r.criterion], s));
    return {
        ...run,
        standard: standardsLabel(s),
        violations,
        allViolations: run.violations,
        ...(review ? { review } : {}),
        ...(run.humanChecks ? { humanChecks: humanChecksForStandards(run.facts, s), enClauses: enUncheckedClauses(s.en, run.facts) } : {}),
        standards: standardsInfo(s, run.violations.length - violations.length, (run.review?.length ?? 0) - (review?.length ?? 0)),
    };
}
/**
 * An AuditResult (a11y_audit_url, each crawl page) reported against the chosen standards. WCAG only
 * leaves it exactly as it was.
 */
export function applyStandardsToResult(result, s) {
    if (!s.en)
        return result;
    const kept = result.findings.filter((f) => inScope(f.wcag, s));
    const findings = kept.map((f) => withEn(f, s.en));
    const review = result.review?.filter((r) => inScope([r.criterion], s));
    const byImpact = { critical: 0, serious: 0, moderate: 0, minor: 0 };
    for (const f of findings)
        byImpact[f.impact]++;
    return {
        ...result,
        summary: { ...result.summary, total: findings.length, byImpact, passed: findings.length === 0 },
        findings,
        ...(review ? { review } : {}),
        ...(result.humanChecks ? { humanChecks: humanChecksForStandards(result.facts, s), enClauses: enUncheckedClauses(s.en, result.facts) } : {}),
        standards: standardsInfo(s, result.findings.length - kept.length, (result.review?.length ?? 0) - (review?.length ?? 0)),
    };
}
