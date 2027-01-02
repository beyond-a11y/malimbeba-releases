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
const VISUAL = "Where ICT provides visual modes of operation";
const AUDITORY = "Where ICT provides auditory modes of operation";
/** V3.2.1's statements are in its clause 4.2, not in the Annex A tables. Titles and opening conditions read from ETSI's PDF, 2026-12-31. */
const FPS_3_2_1 = [
    ["4.2.1", "Usage without vision", VISUAL],
    ["4.2.2", "Usage with limited vision", VISUAL],
    ["4.2.3", "Usage without perception of colour", VISUAL],
    ["4.2.4", "Usage without hearing", AUDITORY],
    ["4.2.5", "Usage with limited hearing", AUDITORY],
    ["4.2.6", "Usage with no or limited vocal capability", "Where ICT requires vocal input from users"],
    ["4.2.7", "Usage with limited manipulation or strength", "Where ICT requires manual actions"],
    ["4.2.8", "Usage with limited reach", "Where ICT products are free-standing or installed"],
    ["4.2.9", "Minimize photosensitive seizure triggers", VISUAL],
    ["4.2.10", "Usage with limited cognition, language or learning", null],
    ["4.2.11", "Privacy", "Where ICT provides features for accessibility"],
].map(([clause, title, when]) => ({ clause, title, when, table: "clause 4.2" }));
/** Functional performance statements never receive a conformance level from automation. */
export function functionalPerformanceStatements(edition) {
    if (edition === "3.2.1")
        return [...FPS_3_2_1];
    return EN_DATA[edition].rows.filter((row) => /^4\.2\./.test(row.clause));
}
/** Check only presence facts that code can inspect; never claim caption accuracy or synchronization. */
export function chapter7Checks(edition, facts) {
    // Both rows are about video; audio-only or an embedded player has nothing to report here.
    if (!facts?.rendered || !facts.videoCount)
        return [];
    const rows = EN_DATA[edition].rows.filter((row) => row.clause === "7.1.1" || row.clause === "7.3");
    return rows.map((row) => {
        if (row.clause === "7.1.1") {
            const total = facts.videoCount;
            const missing = total - (facts.captionedVideoCount ?? 0);
            const found = missing <= 0;
            return {
                clause: row.clause,
                title: row.title,
                status: found ? "Found" : "Not found",
                detail: found
                    ? "Every video element has a caption or subtitle track element. A person must manually check playback, accuracy, synchronization and content."
                    : `${missing} of ${total} video${total === 1 ? "" : "s"} ${missing === 1 ? "has" : "have"} no caption or subtitle track element. A person must manually confirm whether captions are needed.`,
            };
        }
        const found = (facts.videoControlsCount ?? 0) > 0;
        return {
            clause: row.clause,
            title: row.title,
            status: found ? "Found" : "Not found",
            detail: found
                ? "At least one video has native controls. A person must manually verify caption and audio-description controls are usable."
                : "No native video controls were found. A person must manually verify user controls for captions and audio description.",
        };
    });
}
/** The unchecked clauses that no other section of the report shows: not the 4.2 statements, nor video rows with a presence check. */
export function enClausesToAssess(edition, facts, chapter7 = chapter7Checks(edition, facts)) {
    const shown = new Set([...chapter7, ...functionalPerformanceStatements(edition)].map((r) => r.clause));
    return enUncheckedClauses(edition, facts).filter((r) => !shown.has(r.clause));
}
/** The chapter 7 rows of a crawl: "Found" only when every page with a video has it. */
export function crawlChapter7(pages) {
    const seen = new Map();
    for (const p of pages) {
        for (const row of p.result?.chapter7 ?? []) {
            const s = seen.get(row.clause) ?? { row, total: 0, missing: [] };
            s.total++;
            if (row.status === "Not found")
                s.missing.push(p.finalUrl ?? p.url);
            seen.set(row.clause, s);
        }
    }
    const unrendered = pages.filter((p) => p.result && !p.result.facts?.rendered).length;
    const unread = unrendered ? ` ${unrendered} page${unrendered === 1 ? " was" : "s were"} not rendered, so any video there was not checked.` : "";
    return [...seen.values()].map(({ row, total, missing }) => ({
        clause: row.clause,
        title: row.title,
        status: missing.length ? "Not found" : "Found",
        detail: (missing.length ? `Not found on ${missing.length} of ${total} rendered page${total === 1 ? "" : "s"} with video: ${missing.join(", ")}.` : `Found on ${total === 1 ? "the one rendered page" : `all ${total} rendered pages`} with video.`) +
            unread +
            " Presence only: a person must check playback, accuracy, timing and the player's controls.",
    }));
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
        ...(run.humanChecks ? { humanChecks: humanChecksForStandards(run.facts, s), enClauses: enClausesToAssess(s.en, run.facts) } : {}),
        ...(s.en ? { chapter7: chapter7Checks(s.en, run.facts) } : {}),
        ...(s.en ? { functionalPerformance: functionalPerformanceStatements(s.en) } : {}),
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
        ...(result.humanChecks ? { humanChecks: humanChecksForStandards(result.facts, s), enClauses: enClausesToAssess(s.en, result.facts) } : {}),
        chapter7: chapter7Checks(s.en, result.facts),
        // Once per report, as enClauses: a crawl lists them for all its pages together.
        ...(result.humanChecks ? { functionalPerformance: functionalPerformanceStatements(s.en) } : {}),
        standards: standardsInfo(s, result.findings.length - kept.length, (result.review?.length ?? 0) - (review?.length ?? 0)),
    };
}
