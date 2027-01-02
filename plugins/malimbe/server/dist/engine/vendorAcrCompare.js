/**
 * Sets a vendor's VPAT beside Malimbe's own results for the pages checked: each level read from
 * the VPAT against Malimbe's level for that criterion, and what Malimbe found in the product
 * whatever the VPAT says or leaves out. It reports what the checks found and no more.
 */
import { pageTally } from "./acr.js";
import { TOOL_FILES } from "./acrEvidence.js";
import { personMeets } from "./personMeets.js";
import { keyOf, otherEditionNamed, titleNearest } from "./vendorAcr.js";
const MAX_SELECTORS = 3;
function toolOf(page, finding) {
    if (page.keyboard?.findings.includes(finding))
        return TOOL_FILES.keyboard;
    if (page.readingOrder?.findings.includes(finding))
        return TOOL_FILES.readingOrder;
    if (page.statusMessages?.findings.includes(finding))
        return TOOL_FILES.statusMessages;
    return TOOL_FILES.audit;
}
function pageFailures(page, key, findings) {
    const groups = new Map();
    for (const f of findings) {
        const group = `${f.ruleId}|${toolOf(page, f)}`;
        groups.set(group, [...(groups.get(group) ?? []), f]);
    }
    return [...groups.values()].map((group) => {
        const meets = group.map(personMeets).find(Boolean);
        return {
            ruleId: group[0].ruleId,
            title: group[0].title,
            page: page.name,
            count: group.length,
            selectors: [...new Set(group.map((f) => f.selector).filter(Boolean))].slice(0, MAX_SELECTORS),
            evidence: `${key}__${toolOf(page, group[0])}.json`,
            ...(meets ? { personMeets: meets } : {}),
        };
    });
}
/**
 * The pages a row's criterion fails on. A level the standard sets (4.1.1, by the W3C errata) rests
 * on no check, so no finding counts against it.
 */
function tallyFor(row, wcag, pages) {
    return wcag && row.basis !== "standard" ? pageTally(wcag, pages) : undefined;
}
function statementFor(row, failing, unchecked, partly, total) {
    const pages = total === 1 ? "page" : "pages";
    if (failing) {
        const missed = unchecked ? ` ${unchecked} ${unchecked === 1 ? "page was" : "pages were"} not checked for this criterion.` : "";
        const some = partly ? ` Not every check ran on ${partly} other ${partly === 1 ? "page" : "pages"}.` : "";
        return `Malimbe found failures on ${failing} of ${total} ${pages}.${missed}${some}`;
    }
    if (row.basis === "standard")
        return "Set by the W3C errata, not by a check.";
    if (row.conformance === "Supports")
        return "No defect found by the checks named.";
    if (row.conformance === "Not Applicable")
        return `Malimbe found nothing on the ${total} ${pages} that this criterion applies to.`;
    return "Not evaluated by Malimbe.";
}
const IMPACTS = ["critical", "serious", "moderate", "minor"];
/**
 * Malimbe's results for every WCAG 2.2 Level A and AA criterion on the pages checked, and for each
 * criterion whose VPAT row could not be read. It says what the checks found and no more: a
 * criterion without a failure is "no defect found", never a pass.
 */
function productSummary(vendor, decision, pages, keys) {
    const claims = new Map(vendor.claims.map((claim) => [keyOf(claim), claim]));
    const unreadRows = new Map(vendor.unread.map((row) => [keyOf(row), row]));
    const counted = new Set();
    const criteria = { total: decision.rows.length, failing: 0, noDefect: 0, notApplicable: 0, notEvaluated: 0, setByStandard: 0 };
    const failing = [];
    const unread = [];
    const entry = (kind, row, number, wcag) => {
        const tally = tallyFor(row, wcag, pages);
        const failures = tally ? [...tally.failing].flatMap(([page, findings]) => pageFailures(page, keys[pages.indexOf(page)] ?? page.name, findings)) : [];
        if (kind === "wcag")
            for (const findings of tally?.failing.values() ?? [])
                for (const f of findings)
                    counted.add(f);
        const key = `${kind}:${number}`;
        const claim = claims.get(key);
        const missed = unreadRows.get(key);
        return {
            kind,
            criterion: number,
            name: row.name,
            malimbebaLevel: row.conformance,
            statement: statementFor(row, tally?.failing.size ?? 0, tally?.unchecked.length ?? 0, tally?.partly.length ?? 0, pages.length),
            vendorRow: claim ? "read" : missed ? "not read" : "no row found",
            ...(claim ? { vendorLevel: claim.level } : {}),
            ...(missed && !claim ? { vendorNote: missed.why } : {}),
            ...(failures.length ? { failures } : {}),
            failed: (tally?.failing.size ?? 0) > 0,
        };
    };
    for (const row of decision.rows) {
        const { failed, ...found } = entry("wcag", row, row.criterion, row.criterion);
        if (failed) {
            criteria.failing++;
            failing.push(found);
            continue;
        }
        if (row.basis === "standard")
            criteria.setByStandard++;
        else if (row.conformance === "Supports")
            criteria.noDefect++;
        else if (row.conformance === "Not Applicable")
            criteria.notApplicable++;
        else
            criteria.notEvaluated++;
        if (found.vendorRow === "not read")
            unread.push(found);
    }
    // A clause whose row could not be read, when this check includes EN 301 549. WCAG failures are listed above once.
    for (const row of decision.en?.rows ?? []) {
        if (!unreadRows.has(`en:${row.clause}`))
            continue;
        const { failed: _failed, ...found } = entry("en", row, row.clause, row.wcag);
        unread.push(found);
    }
    const count = (impact) => [...counted].filter((f) => f.impact === impact).length;
    const [critical, serious, moderate, minor] = IMPACTS.map(count);
    return { criteria, findings: { total: counted.size, critical, serious, moderate, minor }, failing, unread };
}
export function compareVendorAcr(vendor, decision, pages, keys = []) {
    const enEdition = decision.en?.edition;
    const rows = vendor.claims.map((claim) => {
        const found = claim.kind === "wcag"
            ? decision.rows.find((row) => row.criterion === claim.criterion)
            : decision.en?.rows.find((row) => row.clause === claim.criterion);
        const base = { kind: claim.kind, criterion: claim.criterion, vendorLevel: claim.level, vendorRemarks: claim.remarks };
        const notSetBeside = (why) => ({
            ...base,
            // The title the report printed the row under, as Malimbe knows it.
            name: titleNearest(keyOf(claim), claim.printed ?? "") ?? "",
            malimbebaLevel: "Not Evaluated",
            agreement: "Not evaluated by Malimbe",
            malimbebaRemarks: why,
            statement: "Not evaluated by Malimbe.",
        });
        const other = claim.kind === "en" && enEdition && claim.printed ? otherEditionNamed(claim.criterion, claim.printed, enEdition) : undefined;
        if (other) {
            return notSetBeside(`The report prints ${claim.criterion} under its title in EN 301 549 V${other.edition}. In V${enEdition}, the edition of this check, `
                + `${claim.criterion} is another requirement ("${found?.name ?? ""}"), so Malimbe's result is not set beside the vendor's level.`);
        }
        if (!found) {
            const why = claim.kind === "wcag"
                ? `Malimbe's report covers the WCAG 2.2 Level A and AA criteria; ${claim.criterion} is not one of them.`
                : enEdition
                    ? `Malimbe's table for EN 301 549 V${enEdition} has no clause ${claim.criterion}.`
                    : "EN 301 549 was not included in this check.";
            return notSetBeside(why);
        }
        const wcag = claim.kind === "wcag" ? claim.criterion : found.wcag;
        const tally = tallyFor(found, wcag, pages);
        const failures = [...tally?.failing ?? []].flatMap(([page, findings]) => pageFailures(page, keys[pages.indexOf(page)] ?? page.name, findings));
        return {
            ...base,
            name: found.name,
            malimbebaLevel: found.conformance,
            agreement: found.conformance === "Not Evaluated"
                ? "Not evaluated by Malimbe"
                : found.conformance === claim.level ? "Agree" : "Differ",
            malimbebaRemarks: found.remarks,
            statement: statementFor(found, tally?.failing.size ?? 0, tally?.unchecked.length ?? 0, tally?.partly.length ?? 0, pages.length),
            ...(failures.length ? { failures } : {}),
        };
    });
    const product = productSummary(vendor, decision, pages, keys);
    const failures = [...rows, ...product.failing, ...product.unread].flatMap((row) => row.failures ?? []);
    const without = new Map(failures.filter((f) => !f.personMeets).map((f) => [f.ruleId, f.title]));
    return { rows, unparsed: vendor.problems, withoutPersonText: [...without].map(([ruleId, title]) => ({ ruleId, title })), product };
}
