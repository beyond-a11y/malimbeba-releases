import { CHECKS_BY_CRITERION, WCAG_COVERAGE } from "../rules/wcagCoverage.js";
import { EN_DATA } from "../rules/en301549Data.js";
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
export const ACR_LEVELS = ["Supports", "Partially Supports", "Does Not Support", "Not Applicable", "Not Evaluated"];
/** Findings that flag something for a person to judge, not a failure (each says so in its own text). */
export const REVIEW_ONLY_RULES = new Set([
    "reading-order-mismatch",
    "focus-order-mismatch",
    "status-message-autonomous-unannounced",
    "status-message-detached-unannounced",
    "keyboard-walk-incomplete",
    "keyboard-focus-contained",
]);
export function enAcrRowKey(edition, clause) {
    return `en:${edition}:${clause}`;
}
const PARSING_REMARK = "WCAG 2.0 and 2.1 treat this criterion as always supported for HTML (W3C errata); WCAG 2.2 removed it.";
const IMPACT_ORDER = ["critical", "serious", "moderate", "minor"];
const WHEN_WORDS = {
    media: "audio or video",
    forms: "form fields",
    auth: "password field (sign-in)",
};
const CHECK_WORDS = {
    axe: "axe-core",
    rendered: "the rendered checks",
    keyboard: "the keyboard walk",
    readingOrder: "the reading-order check",
    statusMessages: "the status-message check",
    consistency: "the component consistency check",
};
function pageFindings(page) {
    return [
        ...(page.audit?.findings ?? []),
        ...(page.keyboard?.findings ?? []),
        ...(page.readingOrder?.findings ?? []),
        ...(page.statusMessages?.findings ?? []),
    ];
}
function checkRan(page, kind) {
    switch (kind) {
        case "axe": return !!page.audit?.axe;
        case "rendered": return page.audit?.facts?.rendered === true;
        case "keyboard": return !!page.keyboard;
        case "readingOrder": return !!page.readingOrder;
        case "statusMessages": return !!page.statusMessages;
        case "consistency": return false;
    }
}
/** False only when every page was rendered and none has what the criterion is about. */
function applies(when, pages) {
    if (when === "always")
        return true;
    const facts = pages.map((p) => p.audit?.facts);
    if (facts.some((f) => !f || !f.rendered))
        return true;
    const key = when === "media" ? "media" : when === "forms" ? "forms" : "passwordField";
    return facts.some((f) => f[key]);
}
function worstImpact(findings) {
    return IMPACT_ORDER.find((i) => findings.some((f) => f.impact === i)) ?? "minor";
}
function groupBy(items, key) {
    const out = new Map();
    for (const item of items)
        out.set(key(item), [...(out.get(key(item)) ?? []), item]);
    return out;
}
/**
 * Of the pages with no failure for a criterion, those its checks all ran on (cleared) and the
 * rest: some checks ran (partly) or none (unchecked). A page a check never reached is not a page without failures.
 */
export function pageTally(criterion, pages) {
    const failing = failuresFor(criterion, pages);
    // "consistency" compares pages with each other, so no single page runs it.
    const checks = (CHECKS_BY_CRITERION[criterion] ?? []).filter((k) => k !== "consistency");
    const rest = pages.filter((p) => !failing.has(p));
    const cleared = rest.filter((p) => (checks.length ? checks.every((k) => checkRan(p, k)) : !!p.audit));
    const left = rest.filter((p) => !cleared.includes(p));
    const unchecked = left.filter((p) => !p.audit);
    return {
        failing, cleared, unchecked,
        partly: left.filter((p) => p.audit),
        // The report defines Does Not Support as failures on most pages: of those audited at all.
        onMostPages: failing.size * 2 > pages.length - unchecked.length,
    };
}
function failureSentences({ failing, cleared, partly, unchecked }) {
    const lines = [...failing].map(([page, findings]) => {
        const rules = [...groupBy(findings, (f) => f.ruleId)].map(([ruleId, fs]) => `${fs.length} × ${fs[0].title} (\`${ruleId}\`, ${worstImpact(fs)})`);
        return `${page.name}: ${rules.join("; ")}.`;
    });
    const pageCount = (count) => `${count} page${count === 1 ? "" : "s"}`;
    if (cleared.length)
        lines.push(`No failure on the other ${pageCount(cleared.length)}.`);
    if (partly.length)
        lines.push(`Not every check ran on ${pageCount(partly.length)}: ${partly.map((p) => p.name).join(", ")}; the checks that ran found no failure there.`);
    if (unchecked.length)
        lines.push(`Not checked on ${pageCount(unchecked.length)}: ${unchecked.map((p) => p.name).join(", ")}.`);
    return lines;
}
function reviewSentence(criterion, pages) {
    const flags = [];
    for (const page of pages) {
        for (const f of pageFindings(page)) {
            if (REVIEW_ONLY_RULES.has(f.ruleId) && f.wcag.includes(criterion))
                flags.push({ title: f.title, page: page.name });
        }
        for (const r of page.audit?.review ?? [])
            if (r.criterion === criterion)
                flags.push({ title: r.title, page: page.name });
    }
    if (!flags.length)
        return null;
    const parts = [...groupBy(flags, (f) => f.title)].map(([title, fs]) => {
        const perPage = [...groupBy(fs, (f) => f.page)].map(([p, n]) => `${p} ${n.length}`).join(", ");
        return `${title} (${perPage})`;
    });
    return `For review, not failures: ${parts.join("; ")}.`;
}
function keyboardNote(criterion, pages) {
    if (criterion !== "2.1.1")
        return null;
    const stopped = pages.filter((p) => p.keyboard?.incomplete);
    if (!stopped.length)
        return null;
    const list = stopped.map((p) => `${p.name} (${p.keyboard.reachedCount} of ${p.keyboard.expectedCount})`).join(", ");
    return `The keyboard walk stopped before the end on ${list}; controls it did not reach are not counted as failures.`;
}
/** The findings that count against a criterion, by page. Review-only rules never count. */
export function failuresFor(criterion, pages) {
    const failing = new Map();
    for (const page of pages) {
        const fs = pageFindings(page).filter((f) => f.wcag.includes(criterion) && !REVIEW_ONLY_RULES.has(f.ruleId));
        if (fs.length)
            failing.set(page, fs);
    }
    return failing;
}
function automaticRow(c, pages) {
    const tally = pageTally(c.criterion, pages);
    const { failing } = tally;
    const checks = CHECKS_BY_CRITERION[c.criterion] ?? [];
    const missing = checks.filter((k) => !pages.every((p) => checkRan(p, k)));
    const n = pages.length;
    const extra = [keyboardNote(c.criterion, pages), reviewSentence(c.criterion, pages)].filter((s) => !!s);
    const manual = `Manual check: ${c.check}`;
    if (failing.size) {
        const level = tally.onMostPages ? "Does Not Support" : "Partially Supports";
        return { level, remarks: [...failureSentences(tally), ...extra, manual].join(" ") };
    }
    if (!applies(c.when, pages)) {
        const what = WHEN_WORDS[c.when];
        if (c.when === "media") {
            // Video players often load only after a click or once a slider reaches them, so "none at load" is not "none".
            return { level: "Not Evaluated", remarks: `Malimbe found no ${what} element on the ${n} pages when they loaded. Players that load only after a click or later are not seen, so a person must confirm there is no media before this is Not Applicable. ${manual}` };
        }
        return { level: "Not Applicable", remarks: `Malimbe found no ${what} on the ${n} pages when they loaded.` };
    }
    if (!checks.length)
        return { level: "Not Evaluated", remarks: `Not checked by Malimbe. ${manual}` };
    if (missing.length) {
        const which = missing.map((k) => CHECK_WORDS[k]).join(" and ");
        return { level: "Not Evaluated", remarks: `Not checked on every page: ${which} did not run on all ${n}. ${manual}` };
    }
    const checked = c.automated.replace(/ \(run (it|them) separately\)/g, "");
    return { level: "Supports", remarks: [`No failure on the ${n} pages. Checked: ${checked}`, ...extra, manual].join(" ") };
}
function parseEnAcrRowKey(key) {
    const match = /^en:(4\.1\.1|3\.2\.1):(.+)$/.exec(key);
    if (!match)
        return undefined;
    return { edition: match[1], clause: match[2] };
}
function validateOverrides(overrides) {
    for (const [criterion, o] of Object.entries(overrides)) {
        const enKey = parseEnAcrRowKey(criterion);
        const validEnClause = enKey && EN_DATA[enKey.edition].rows.some((r) => r.clause === enKey.clause);
        if (criterion.startsWith("en:") && !validEnClause) {
            throw new Error(`No EN 301 549 clause "${criterion}" to set a level for.`);
        }
        if (criterion !== "4.1.1" && !WCAG_COVERAGE.some((c) => c.criterion === criterion) && !validEnClause) {
            throw new Error(`No WCAG 2.2 A/AA criterion "${criterion}" to set a level for.`);
        }
        if (!ACR_LEVELS.includes(o.level))
            throw new Error(`${criterion}: "${o.level}" is not a VPAT conformance level.`);
        if (!o.reason || !o.reason.trim())
            throw new Error(`${criterion}: a reviewer's level needs a reason.`);
    }
}
function withOverride(base, o, basis) {
    if (!o)
        return { ...base, conformance: base.automaticLevel, basis };
    const by = o.reviewer ? ` (${o.reviewer}${o.at ? `, ${o.at}` : ""})` : "";
    const was = o.level === base.automaticLevel ? "" : ` Malimbe's automatic level was ${base.automaticLevel}.`;
    return { ...base, conformance: o.level, basis: "reviewer", override: o, remarks: `${base.remarks} Reviewer${by}: ${o.reason.trim()}${was}` };
}
function withEnOverride(row, override) {
    const by = override.reviewer ? ` (${override.reviewer}${override.at ? `, ${override.at}` : ""})` : "";
    const was = override.level === row.automaticLevel ? "" : ` Malimbe's automatic level was ${row.automaticLevel}.`;
    return {
        ...row,
        conformance: override.level,
        basis: "reviewer",
        override,
        remarks: `${row.remarks} Reviewer${by}: ${override.reason.trim()}${was}`,
    };
}
function enRowFromStandard(row, edition, wcagRows, overrides) {
    const mapped = row.wcag ? wcagRows.find((candidate) => candidate.criterion === row.wcag) : undefined;
    const key = enAcrRowKey(edition, row.clause);
    const base = {
        criterion: key,
        clause: row.clause,
        name: row.title,
        table: row.table,
        when: row.when,
        ...(row.wcag ? { wcag: row.wcag } : {}),
        conformance: mapped?.conformance ?? "Not Evaluated",
        automaticLevel: mapped?.automaticLevel ?? "Not Evaluated",
        basis: mapped?.basis ?? "unassessed",
        remarks: mapped
            ? `Maps to WCAG ${row.wcag}. ${mapped.remarks}`
            : `Not evaluated by Malimbe. A human must assess this clause.${row.when ? ` Applicability condition: ${row.when}` : " The source table lists no applicability condition."}`,
        ...(mapped?.override ? { override: mapped.override } : {}),
    };
    const override = overrides[key];
    return override ? withEnOverride(base, override) : base;
}
function summarize(rows, pages) {
    const byLevel = Object.fromEntries(ACR_LEVELS.map((level) => [level, rows.filter((row) => row.conformance === level).length]));
    const count = (basis) => rows.filter((row) => row.basis === basis).length;
    return {
        byLevel,
        automatedOnly: count("automated"),
        reviewed: count("reviewer"),
        standard: count("standard"),
        unassessed: count("unassessed"),
        pages,
    };
}
/** Decide every row of a VPAT 2.5 WCAG 2.2 A/AA report from per-page Malimbe evidence. */
export function decideAcr(input) {
    const { pages } = input;
    const overrides = input.overrides ?? {};
    if (!pages.length)
        throw new Error("An ACR needs at least one page of evidence.");
    if (input.enEdition !== undefined && !Object.hasOwn(EN_DATA, input.enEdition))
        throw new Error(`Unsupported EN 301 549 edition "${input.enEdition}".`);
    validateOverrides(overrides);
    const rows = WCAG_COVERAGE.map((c) => {
        const auto = automaticRow(c, pages);
        const base = { criterion: c.criterion, name: c.name, wcagLevel: c.level, automaticLevel: auto.level, remarks: auto.remarks };
        return withOverride(base, overrides[c.criterion], "automated");
    });
    const parsing = { criterion: "4.1.1", name: "Parsing", wcagLevel: "A", automaticLevel: "Supports", remarks: PARSING_REMARK };
    rows.splice(rows.findIndex((r) => r.criterion === "4.1.2"), 0, withOverride(parsing, overrides["4.1.1"], "standard"));
    const summary = summarize(rows, pages.length);
    if (!input.enEdition)
        return { rows, summary };
    const edition = input.enEdition;
    const enRows = EN_DATA[edition].rows.map((r) => enRowFromStandard(r, edition, rows, overrides));
    return {
        rows,
        summary,
        en: {
            edition,
            document: EN_DATA[edition].document,
            rows: enRows,
            summary: summarize(enRows, pages.length),
        },
    };
}
