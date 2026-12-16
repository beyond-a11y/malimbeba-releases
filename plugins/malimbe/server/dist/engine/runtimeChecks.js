import { runExtract } from "./extract.js";
import { confirmFocusContrast, confirmFocusVisible, checkIconControls, checkStateIndicators, checkToggles } from "./nonText.js";
import { runReflow } from "./reflow.js";
import { understandingUrl } from "../rules/wcagCoverage.js";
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
export async function runRuntimeChecks(page, opts = {}) {
    const ex = await runExtract(page);
    const findings = [...ex.findings];
    const reviews = [...ex.reviews];
    const steps = [
        ["Focus visible", "2.4.7", () => confirmFocusVisible(page, ex.focusVisibleNominees)],
        ["Focus indicator contrast", "1.4.11", () => confirmFocusContrast(page, ex.focusNominees)],
        ["Icon-only control contrast", "1.4.11", () => checkIconControls(page, ex.iconNominees)],
        ["Selected state contrast", "1.4.11", () => checkStateIndicators(page)],
        ["Checked state contrast", "1.4.11", () => checkToggles(page, opts.interactive === true)],
        ["Reflow", "1.4.10", () => runReflow(page)],
    ];
    for (const [name, criterion, run] of steps) {
        try {
            const r = await run();
            findings.push(...r.findings);
            reviews.push(...r.reviews);
        }
        catch (e) {
            const msg = e?.message ?? "unknown error";
            console.error(`[malimbeba] ${name} check (WCAG ${criterion}) did not run: ${msg}`);
            reviews.push({
                ruleId: "check-did-not-run", criterion, title: `${name} check did not run`, selector: "document", snippet: "",
                detail: `The automated ${name.toLowerCase()} check failed on this page (${msg.slice(0, 160)}), so its result is unknown.`,
                check: `Check WCAG ${criterion} on this page by hand.`,
            });
        }
    }
    return { html: ex.html, findings, reviews, facts: ex.facts };
}
/** Rendered-check rules that axe already covers; left out when the runtime checks join an axe audit. */
const COVERED_BY_AXE = new Set(["contrast-computed", "target-size"]);
/** Runtime findings in the axe result shape, one entry per rule, for axe-based reports. */
export function runtimeToViolations(findings) {
    const byRule = new Map();
    for (const f of findings) {
        if (COVERED_BY_AXE.has(f.ruleId))
            continue;
        const criteria = (Array.isArray(f.wcag) ? f.wcag : [String(f.wcag)]).filter(Boolean);
        let v = byRule.get(f.ruleId);
        if (!v) {
            v = {
                id: f.ruleId, impact: f.impact, help: f.title,
                helpUrl: understandingUrl(criteria[0] ?? ""),
                criteria, tags: ["malimbe-rendered", ...criteria.map((c) => `wcag${c.replace(/\./g, "")}`)], nodes: [],
            };
            byRule.set(f.ruleId, v);
        }
        v.nodes.push({ target: f.selector, html: f.snippet.slice(0, 200), failureSummary: `${f.detail} Fix: ${f.fix}`.slice(0, 600) });
    }
    return [...byRule.values()];
}
