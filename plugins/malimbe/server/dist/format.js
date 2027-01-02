import { leftOutText } from "./rules/en301549.js";
import { EN_CHAPTERS } from "./rules/standards.js";
import { CHARACTER_LIMIT } from "./constants.js";
/**
 * `reserve` raises the effective budget above CHARACTER_LIMIT for callers
 * that deliberately embedded a large, already-size-gated blob (e.g. a
 * screenshot data: URI up to MAX_INLINE_IMAGE_DATA_URI_LENGTH) \u2014 without it,
 * clamp's default 20,000-char budget would slice through the base64 partway
 * in, both corrupting the image into a broken data: URI and discarding
 * everything after it (the rest of the prompt). Ordinary text-only callers
 * pass no `reserve` and keep the original behavior exactly.
 */
export function clamp(text, reserve = 0) {
    const limit = CHARACTER_LIMIT + Math.max(0, reserve);
    return text.length > limit
        ? text.slice(0, limit) + "\n\n\u2026 (truncated)"
        : text;
}
export function urlAuditToMarkdown(url, finalUrl, result) {
    const head = `# Accessibility audit — ${url}` + (finalUrl && finalUrl !== url ? `\n(resolved to ${finalUrl})` : "");
    return head + "\n\n" + auditToMarkdown(result);
}
export function aggregateCrawl(pages, requested) {
    const byImpact = { critical: 0, serious: 0, moderate: 0, minor: 0 };
    const ruleCounts = new Map();
    const pagesWithCritical = [];
    let totalFindings = 0;
    let pagesAudited = 0;
    let pagesFailed = 0;
    let pagesWithAxe = 0;
    for (const p of pages) {
        if (!p.ok || !p.result) {
            pagesFailed++;
            continue;
        }
        pagesAudited++;
        if (p.result.axe)
            pagesWithAxe++;
        let critHere = 0;
        for (const f of p.result.findings) {
            totalFindings++;
            byImpact[f.impact]++;
            if (f.impact === "critical")
                critHere++;
            const rec = ruleCounts.get(f.ruleId) ?? { ruleId: f.ruleId, title: f.title, count: 0, wcag: [], level: f.level };
            rec.count++;
            for (const c of [f.wcag].flat().filter(Boolean))
                if (!rec.wcag.includes(c))
                    rec.wcag.push(c);
            for (const e of f.en ?? [])
                if (!(rec.en ??= []).includes(e))
                    rec.en.push(e);
            ruleCounts.set(f.ruleId, rec);
        }
        if (critHere > 0)
            pagesWithCritical.push(p.url);
    }
    const byRule = [...ruleCounts.values()].sort((a, b) => b.count - a.count);
    const topRules = byRule.slice(0, 8);
    return {
        pagesRequested: requested,
        pagesVisited: pages.length,
        pagesAudited,
        pagesFailed,
        totalFindings,
        byImpact,
        pagesWithCritical,
        topRules,
        byRule,
        pagesWithAxe,
        verdict: byImpact.critical > 0 ? "BLOCKED" : pagesAudited === 0 || pagesFailed > 0 || pagesWithAxe < pagesAudited ? "INCOMPLETE" : "PASS",
    };
}
export function crawlToMarkdown(startUrl, pages, agg, standards) {
    const verdictLine = agg.verdict === "BLOCKED"
        ? `## ⛔ ${agg.byImpact.critical} critical defect(s) across the crawl — release BLOCKED`
        : agg.verdict === "INCOMPLETE"
            ? agg.pagesAudited === 0
                ? `## ⚠️ No pages could be audited — verdict INCOMPLETE, not a pass`
                : agg.pagesFailed > 0
                    ? `## ⚠️ No critical defects on the ${agg.pagesAudited} page(s) audited, but ${agg.pagesFailed} could not be audited — verdict INCOMPLETE`
                    : `## ⚠️ No critical defects found, but axe-core did not run on ${agg.pagesAudited - agg.pagesWithAxe} of ${agg.pagesAudited} page(s) — verdict INCOMPLETE`
            : `## ✅ No critical defects found across the crawl`;
    const summary = `# Crawl audit — ${startUrl}\n\n${verdictLine}\n\n` +
        `Audited **${agg.pagesAudited}** page(s) (requested up to ${agg.pagesRequested}` +
        `${agg.pagesFailed ? `, ${agg.pagesFailed} unreachable` : ""}). ` +
        `**${agg.totalFindings}** total issue(s): ${agg.byImpact.critical} critical, ${agg.byImpact.serious} serious, ${agg.byImpact.moderate} moderate, ${agg.byImpact.minor} minor. ` +
        `axe-core (WCAG 2.2 A and AA) ran on ${agg.pagesWithAxe} of ${agg.pagesAudited} audited page(s); every page also had Malimbe's own rules${agg.pagesWithAxe ? " and rendered checks" : ""}.`;
    // Every rule, with the criterion (and EN clause) it fails, so the crawl text can be read against either standard.
    const wcagFirst = !standards?.en || standards.wcag;
    const rules = agg.byRule ?? agg.topRules;
    const topRules = rules.length
        ? `\n\n**Issues by rule, most common first (${rules.length}):**\n` +
            rules.map((r) => `- ${r.title} (\`${r.ruleId}\`) — ${criteriaLabel(r.wcag, r.level, standards?.en ? r.en : undefined, wcagFirst)} — ${r.count}×`).join("\n")
        : "";
    const critPages = agg.pagesWithCritical.length
        ? "\n\n**Pages with critical defects:**\n" + agg.pagesWithCritical.map((u) => `- ${u}`).join("\n")
        : "";
    const perPage = "\n\n**Per page:**\n" +
        pages
            .map((p) => {
            if (!p.ok || !p.result)
                return `- ⚠️ ${p.url} — ${p.error || "unreachable"}`;
            const s = p.result.summary;
            const mark = s.byImpact.critical > 0 ? "⛔" : s.total > 0 ? "•" : "✅";
            const moved = p.finalUrl ? ` (landed on ${p.finalUrl})` : "";
            return `- ${mark} ${p.url}${moved} — ${s.total} issue(s) (${s.byImpact.critical}C/${s.byImpact.serious}S/${s.byImpact.moderate}M/${s.byImpact.minor}m)`;
        })
            .join("\n");
    return clamp(summary + topRules + critPages + perPage);
}
/** Review items shown in markdown; the rest are counted (JSON carries all). */
const REVIEW_SHOWN_MAX = 30;
/** Budget for the found review items. Items stop whole at this size and the rest are counted;
 *  the criteria and clause lists after them are bounded by the standard and always shown whole. */
const REVIEW_SECTION_LIMIT = 10000;
/**
 * "Needs a human check": what the scan found on this page but cannot judge,
 * then every WCAG criterion that applies and what a person must check. Shown
 * in every report, so a clean automated result is never read as a pass.
 */
export function humanCheckMarkdown(review, checks, standards, enClauses, chapter7, functionalPerformance) {
    const items = review ?? [];
    const crit = checks ?? [];
    const unchecked = standards?.en ? enClauses ?? [] : [];
    if (!items.length && !crit.length && !unchecked.length && !chapter7?.length && !functionalPerformance?.length)
        return "";
    const parts = ["## Needs a human check", "", "A person has to pass or fail these. Automated checks cannot decide them, so they are not counted as passes."];
    if (items.length) {
        parts.push("", `### Found on this page (${items.length})`);
        let used = 0;
        let shown = 0;
        for (const r of items.slice(0, REVIEW_SHOWN_MAX)) {
            const item = [`- **[${r.criterion}] ${r.title}**${r.snippet ? ` — \`${r.snippet}\`` : ""}`, `  - Found: ${r.detail}`, `  - Check: ${r.check}`];
            const size = item.join("\n").length + 1;
            if (shown > 0 && used + size > REVIEW_SECTION_LIMIT)
                break;
            parts.push(...item);
            used += size;
            shown++;
        }
        if (items.length > shown)
            parts.push(`- … ${items.length - shown} more found item(s) (response_format "json" lists all).`);
    }
    if (crit.length) {
        const en = standards?.en;
        if (!en) {
            parts.push("", `### WCAG 2.2 A and AA criteria to check by hand (${crit.length} apply)`);
            for (const c of crit)
                parts.push(`- **${c.criterion} ${c.name}** (${c.level}): ${c.check}`);
        }
        else if (standards.wcag) {
            parts.push("", `### WCAG 2.2 A and AA criteria to check by hand, with their ${en.document} clause (${crit.length} apply)`);
            for (const c of crit)
                parts.push(`- **${c.criterion} ${c.name}** (${c.level}${c.en ? `; EN ${c.en}` : `; no clause in ${en.document}`}): ${c.check}`);
        }
        else {
            parts.push("", `### ${en.document} clauses to check by hand (${crit.length} apply)`);
            for (const c of crit)
                parts.push(`- **EN ${c.en} ${c.name}** (WCAG ${c.criterion}, ${c.level}): ${c.check}`);
        }
    }
    if (chapter7?.length) {
        parts.push("", "### EN 301 549 chapter 7 presence checks");
        for (const check of chapter7) {
            parts.push(`- **EN ${check.clause} ${check.title}: ${check.status}.** ${check.detail}`);
        }
    }
    if (functionalPerformance?.length) {
        parts.push("", "### EN 301 549 functional performance statements");
        parts.push("Automated checks do not decide these statements. A person must assess the statement against the tested ICT.");
        for (const row of functionalPerformance) {
            parts.push(`- **EN ${row.clause} ${row.title}.** Applicability: ${row.when ?? "No applicability condition is stated."}`);
        }
    }
    const main = parts.join("\n");
    return unchecked.length && standards?.en ? `${main}\n\n${enUncheckedMarkdown(standards.en, unchecked)}` : main;
}
const EVERY_WEB_PAGE = /^Where (the )?ICT is(, or includes,)? a web page$/i;
/** EN 301 549 clauses Malimbe has no check for, split into those every web page meets and those with a condition. */
function enUncheckedMarkdown(en, rows) {
    const every = rows.filter((r) => r.when === null || EVERY_WEB_PAGE.test(r.when));
    const conditional = rows.filter((r) => !(r.when === null || EVERY_WEB_PAGE.test(r.when)));
    const parts = [
        `### ${en.document} clauses Malimbe has no check for (${rows.length})`,
        "",
        `Malimbe does not test these, so nothing here is a pass or a fail. Assess each one against its clause in ${en.document} (${en.url}), from ${en.tables.join(" and ")}.`,
    ];
    if (every.length) {
        parts.push("", `#### Apply to every web page (${every.length})`);
        for (const r of every)
            parts.push(`- **${r.clause}** ${r.title}`);
    }
    if (conditional.length) {
        // One line per chapter of the standard, so a reader can pass over chapters that cannot apply
        // (two-way voice, hardware) without reading a hundred conditions; the conditions stay in the JSON.
        const tables = en.tables.map((t) => t.split(":")[0]).join(" and ");
        parts.push("", `#### Apply only where the condition holds (${conditional.length})`, "", `Each applies only where its condition holds; the conditions are in ${tables} of the standard, and response_format "json" gives each one (enClauses). By chapter:`);
        const chapters = new Map();
        for (const r of conditional) {
            const ch = r.clause.split(".")[0];
            chapters.set(ch, [...(chapters.get(ch) ?? []), r]);
        }
        for (const [ch, list] of chapters) {
            const title = EN_CHAPTERS[en.edition][ch];
            parts.push(`- **${ch}${title ? ` ${title}` : ""}** (${list.length}): ${list.map((r) => `${r.clause} ${r.title}`).join("; ")}`);
        }
    }
    return parts.join("\n");
}
/** The human-check section for a crawl: every page's review items (named by page), then the criteria once. */
export function crawlHumanCheckMarkdown(pages, checks, standards, enClauses, chapter7, functionalPerformance) {
    const all = pages.flatMap((p) => (p.ok && p.result?.review ? p.result.review.map((r) => ({ ...r, title: `${r.title} (${p.finalUrl ?? p.url})` })) : []));
    // "axe-core and the rendered checks did not run" is the same on every static page: say it once.
    const notRun = all.filter((r) => r.ruleId === "rendered-checks-not-run");
    const items = all.filter((r) => r.ruleId !== "rendered-checks-not-run");
    if (notRun.length)
        items.unshift({ ...notRun[0], title: `axe-core and the rendered checks did not run (${notRun.length} page(s))` });
    return humanCheckMarkdown(items, checks, standards, enClauses, chapter7, functionalPerformance);
}
/** Which engines produced the result, so a reader knows whether axe-core ran. */
function enginesLine(result) {
    return result.axe
        ? `Engines: axe-core${result.axe.version ? ` ${result.axe.version}` : ""} (${result.axe.rulesRun} rules, WCAG 2.2 A and AA) on the rendered page, plus Malimbe's own rules and rendered checks.`
        : "Engines: Malimbe's own rules only; axe-core did not run (see \"Needs a human check\").";
}
/** "WCAG 1.4.3, level AA" (with "EN 9.1.4.3" when EN 301 549 is reported), or "best practice" for an axe rule tied to no single criterion. */
function criteriaLabel(wcag, level, en, wcagFirst = true) {
    const list = [wcag].flat().filter(Boolean);
    if (!list.length)
        return "best practice, no single WCAG criterion";
    if (!en?.length)
        return `WCAG ${list.join(", ")}, level ${level}`;
    return wcagFirst ? `WCAG ${list.join(", ")}, level ${level}; EN ${en.join(", ")}` : `EN ${en.join(", ")} (WCAG ${list.join(", ")}, level ${level})`;
}
export function auditToMarkdown(result) {
    const { summary, findings } = result;
    const std = result.standards;
    const engines = `\n\n${enginesLine(result)}` +
        (std ? `\nStandards: ${std.label}.` : "") +
        (std ? ` ${leftOutText(std, "issue(s)")}`.trimEnd() : "");
    const human = humanCheckMarkdown(result.review, result.humanChecks, result.standards, result.enClauses, result.chapter7, result.functionalPerformance);
    const tail = human ? `\n\n${human}` : "";
    const reviewCount = result.review?.length ?? 0;
    if (summary.passed) {
        const pending = reviewCount
            ? ` ${reviewCount} item(s) on this page need a human check (below), so this is not a pass yet.`
            : "";
        const none = std?.leftOut
            ? `No violations found that have a clause in ${std.en?.document}, across ${summary.rulesChecked} rules (${std.leftOut} issue(s) without one were left out, below).`
            : `✅ No violations found across ${summary.rulesChecked} rules.`;
        return `${none}${pending} A clean automated result is necessary, not sufficient: dynamic behaviour and actual screen-reader output still need a person.${engines}${tail}`;
    }
    const head = `Found **${summary.total}** issue(s) across ${summary.rulesChecked} rules — ` +
        `${summary.byImpact.critical} critical, ${summary.byImpact.serious} serious, ` +
        `${summary.byImpact.moderate} moderate, ${summary.byImpact.minor} minor.` + engines;
    const body = findings
        .map((f, i) => `\n**${i + 1}. [${f.impact}] ${f.title}** (${criteriaLabel(f.wcag, f.level, f.en, std?.wcag ?? true)})\n` +
        `- Element: \`${f.snippet}\`\n` +
        `- Problem: ${f.detail}\n` +
        `- Fix: ${f.fix}`)
        .join("\n");
    return clamp(`${head}\n${body}`) + tail;
}
const METHOD_LABEL = {
    automated: "auto",
    hybrid: "auto+manual",
    attested: "manual",
    "design-time": "design",
};
export function checklistToMarkdown(sections) {
    const body = sections
        .map((s) => {
        const items = s.items
            .map((i) => {
            const how = METHOD_LABEL[i.method] ?? i.method;
            const rules = i.ruleIds.length ? ` [${i.ruleIds.join(", ")}]` : "";
            return `  - **${i.id}** ${i.text}\n    _${how} → ${i.gate}${rules}_`;
        })
            .join("\n");
        return `### ${s.id}. ${s.name}\n${items}`;
    })
        .join("\n\n");
    return clamp(body);
}
/** " — EN 9.1.4.3 (WCAG 1.4.3)", or that the edition has no clause for it; "" for WCAG only. */
function gateClause(f, std) {
    if (!std || !f.en)
        return "";
    if (!f.criteria?.length)
        return ` — best practice, no clause in ${std.en.document}`;
    const wcag = `WCAG ${f.criteria.join(", ")}`;
    if (!f.en.length)
        return ` — ${wcag}, no clause in ${std.en.document}`;
    return std.wcag ? ` — ${wcag}; EN ${f.en.join(", ")}` : ` — EN ${f.en.join(", ")} (${wcag})`;
}
export function gateToMarkdown(r) {
    const std = r.standards;
    const stdLine = std
        ? `\n\n**Standards:** ${std.label}. The gate counts every finding, with or without a clause` +
            `${std.findingsWithoutClause ? ` (${std.findingsWithoutClause} without one)` : ""}. ` +
            `${std.clausesWithoutCheck} EN 301 549 V${std.en.edition} clauses are not checked by Malimbe: a person has to assess the ones that apply.`
        : "";
    const line = (f) => `${f.evidence[0] ? `\`${f.evidence[0]}\`` : `\`${f.ruleId}\``} — ${f.detail}${gateClause(f, std)}`;
    const tierLine = r.tier
        ? `Risk **Tier ${r.tier}** (${r.tierName}). `
        : `Risk tier **unresolved** (unknown component). `;
    const warnLine = r.warnings.map((w) => `\n\n**Warning:** ${w}`).join("");
    const p = r.provenance;
    const provLine = `\n\n**Audited artifact:** ${p.name}${p.ref ? ` — \`${p.ref}\`` : ""} ` +
        `${p.satisfiesAutomatedGate ? "✓ counts as evidence" : "✗ does NOT satisfy the automated gate"}\n` +
        `_${p.caveat}_`;
    const rows = r.gates
        .map((g) => {
        const mark = g.status === "pass" ? "✅" : "⛔";
        const detail = g.findings?.length
            ? "\n" + g.findings.map((f) => `      · ${line(f)}`).join("\n")
            : "";
        return `  ${mark} **${g.name}** (${g.evidence}) — ${g.reason}${detail}`;
    })
        .join("\n");
    const header = r.verdict === "PASS"
        ? `## ✅ ENTERPRISE RELEASE GATE: PASS`
        : `## ⛔ ENTERPRISE RELEASE GATE: BLOCKED`;
    const crit = r.criticalDefects.length
        ? `\n\n**${r.criticalDefects.length} critical defect(s)** — release cannot proceed while any remain:\n` +
            r.criticalDefects.map((f) => `  · ${line(f)}`).join("\n")
        : "";
    const footer = r.verdict === "PASS"
        ? `\n\nAll seven gates passed and no critical defects remain, for the artifact named above. Attestations are trust-based — a PASS confirms the gate conditions were recorded as met, not that manual reviews were done well.`
        : `\n\n${r.unmet.length} gate(s) unmet. Resolve every item and re-run. In CI, this verdict should fail the build.`;
    return clamp(`${header}\n\n${tierLine}${warnLine}${provLine}${stdLine}\n\nGate status:\n\n${rows}${crit}${footer}`);
}
export function guidanceToMarkdown(g) {
    const kb = g.keyboard.map((k) => `  - \`${k.key}\` — ${k.action}`).join("\n");
    return clamp(`## Accessible ${g.component}\n\n` +
        `**Roles:** ${g.roles.join(", ")}\n\n` +
        `**ARIA:** ${g.aria.join("; ")}\n\n` +
        `**Keyboard:**\n${kb}\n\n` +
        `**Focus management:**\n${g.focus.map((f) => `  - ${f}`).join("\n")}\n\n` +
        `**Avoid:**\n${g.pitfalls.map((p) => `  - ${p}`).join("\n")}\n\n` +
        `**WCAG:** ${g.wcag.join(", ")}`);
}
