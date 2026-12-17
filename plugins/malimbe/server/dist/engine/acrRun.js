import { auditHtml } from "./audit.js";
import { addRenderedResults, obtainHtml } from "./fetch.js";
import { runKeyboardWalkthrough } from "./keyboard.js";
import { runReadingOrderCheck } from "./readingOrder.js";
import { runStatusMessageCheck } from "./statusMessages.js";
import { auditEvidence, findingsEvidence, keyboardEvidence } from "./acrEvidence.js";
/** Pages loaded at once. Each page is four loads; sites refuse bursts (ucla.edu sent 403 after about 50). */
const PAGE_CONCURRENCY = 3;
async function collectPage(name, url) {
    const problems = [];
    const page = { name, url };
    const fetched = await obtainHtml(url, "browser");
    if (!fetched.ok || fetched.mode !== "browser") {
        problems.push(`${name}: the page audit did not run in a browser (${fetched.error ?? fetched.degradedReason ?? `HTTP ${fetched.status}`}).`);
    }
    else {
        const audit = auditEvidence({ ok: true, result: addRenderedResults(auditHtml(fetched.html), fetched, true) });
        if (audit)
            page.audit = audit;
        if (!audit?.axe)
            problems.push(`${name}: axe-core did not run.`);
        page.url = fetched.finalUrl || url;
    }
    const kb = await runKeyboardWalkthrough(url);
    const keyboard = kb.error ? undefined : keyboardEvidence(kb);
    if (keyboard)
        page.keyboard = keyboard;
    else
        problems.push(`${name}: the keyboard walk did not run (${kb.error ?? "no result"}).`);
    const ro = await runReadingOrderCheck(url);
    const readingOrder = findingsEvidence(ro);
    if (readingOrder)
        page.readingOrder = readingOrder;
    else
        problems.push(`${name}: the reading-order check did not run (${ro.error ?? "no result"}).`);
    const sm = await runStatusMessageCheck(url);
    const statusMessages = findingsEvidence(sm);
    if (statusMessages)
        page.statusMessages = statusMessages;
    else
        problems.push(`${name}: the status-message check did not run (${sm.error ?? "no result"}).`);
    return { page, problems };
}
export async function runAcrEvidence(targets) {
    const results = new Array(targets.length);
    let next = 0;
    const worker = async () => {
        while (next < targets.length) {
            const i = next++;
            results[i] = await collectPage(targets[i].name, targets[i].url);
        }
    };
    await Promise.all(Array.from({ length: Math.min(PAGE_CONCURRENCY, targets.length) }, worker));
    const axeVersion = results.map((r) => r.page.audit?.axe?.version).find(Boolean);
    return { pages: results.map((r) => r.page), problems: results.flatMap((r) => r.problems), ...(axeVersion ? { axeVersion } : {}) };
}
