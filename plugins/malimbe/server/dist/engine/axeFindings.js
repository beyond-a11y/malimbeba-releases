import { loadAxeSource, runInjectedAxe } from "./axe.js";
import { withTimeout } from "./timeout.js";
/** axe on a large page can take a while; past this the audit says axe did not run. */
const AXE_TIMEOUT_MS = 60_000;
const levelOf = (tags) => tags.some((t) => /^wcag2\d?a$/.test(t)) ? "A" : "AA";
/** axe violations as Malimbe findings: one per element, the same shape as the static and rendered rules. */
export function axeViolationsToFindings(violations) {
    return violations.flatMap((v) => v.nodes.map((n) => ({
        ruleId: v.id,
        title: v.help,
        wcag: [...v.criteria],
        level: levelOf(v.tags),
        impact: v.impact,
        selector: n.target,
        snippet: n.html,
        detail: n.failureSummary || v.help,
        fix: `See ${v.helpUrl}`,
    })));
}
/**
 * Inject axe-core into a rendered page and run it with the options of
 * record (the same as a11y_audit_axe, whole-page rules included). Runs
 * before the rendered checks, which move focus and resize the viewport.
 */
export async function runAxeForRender(page) {
    try {
        const lib = await loadAxeSource();
        if (!lib)
            throw new Error("axe-core source unavailable; reinstall the axe-core dependency");
        await withTimeout(page.addScriptTag({ content: lib.source }), AXE_TIMEOUT_MS, "inject axe-core");
        const run = await withTimeout(runInjectedAxe(page, true), AXE_TIMEOUT_MS, "axe-core run");
        return {
            findings: axeViolationsToFindings(run.violations),
            axe: { ...(lib.version ? { version: lib.version } : {}), rulesRun: run.rulesRun, incomplete: run.incompleteCount },
        };
    }
    catch (e) {
        const msg = e?.message ?? "unknown error";
        console.error(`[malimbeba] axe-core did not run on the rendered page: ${msg}`);
        return {
            findings: [],
            review: {
                ruleId: "axe-did-not-run", criterion: "WCAG 2.2 A and AA", title: "axe-core did not run",
                selector: "document", snippet: "",
                detail: `axe-core could not run on this page (${msg.slice(0, 160)}), so only Malimbe's own rules and rendered checks are in this report.`,
                check: "Run a11y_audit_axe on this page, or check WCAG 2.2 A and AA by hand.",
            },
        };
    }
}
