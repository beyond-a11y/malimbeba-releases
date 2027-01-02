/** One vendor VPAT check, start to finish. The MCP tool and the local UI both run this. */
import { existsSync } from "node:fs";
import { basename, resolve, win32 } from "node:path";
import { decideAcr } from "./acr.js";
import { loadAcrEvidence, saveAcrEvidence, savedTestDate } from "./acrEvidence.js";
import { runAcrEvidence } from "./acrRun.js";
import { slugForAcr } from "./acrStore.js";
import { browserVersion } from "./render.js";
import { parseVendorAcr } from "./vendorAcr.js";
import { compareVendorAcr } from "./vendorAcrCompare.js";
import { checkVendorAcrId, renderVendorAcrReport, vendorAcrDirectory, writeVendorAcrPdf, writeVendorAcrReport, } from "./vendorAcrReport.js";
import { SERVER_VERSION } from "../constants.js";
/** File-name keys for live pages, distinct even when two pages share a name. */
function pageKeys(names) {
    const keys = [];
    for (const name of names) {
        const slug = slugForAcr(name);
        let key = slug;
        for (let i = 2; keys.includes(key); i++)
            key = `${slug}-${i}`;
        keys.push(key);
    }
    return keys;
}
/** The title's id, numbered when an earlier check has it, so that check and its evidence are kept. */
function freeId(title, root) {
    const slug = slugForAcr(title);
    const taken = (id) => [`${id}.json`, id].some((name) => existsSync(resolve(vendorAcrDirectory(root), name)));
    let id = slug;
    for (let i = 2; taken(id); i++)
        id = `${slug}-${i}`;
    return id;
}
/** The report is already saved, so a print failure is reported instead of thrown. */
async function printPdf(report, root) {
    try {
        const pdf = await writeVendorAcrPdf(report, root);
        return pdf ? { pdf } : { pdfSkipped: "No browser available to print the PDF; run a11y_browser_check." };
    }
    catch (error) {
        return { pdfSkipped: `The PDF could not be printed: ${error instanceof Error ? error.message : String(error)}` };
    }
}
export async function runVendorAcrCheck(input, { root = process.cwd(), pdf = false } = {}) {
    const title = input.title?.trim() || "Vendor VPAT comparison";
    const redact = input.redact?.filter((term) => term.trim());
    const redacted = !!redact?.length;
    const id = checkVendorAcrId(input.id ?? freeId(title, root), redact);
    const { resultsDir } = input;
    // Everything that can be refused is refused before any page is loaded.
    const targets = input.pages.map((page) => {
        if (resultsDir ? !page.key : !page.url) {
            throw new Error(resultsDir
                ? `Page "${page.name}" needs a key when results_dir is given.`
                : `Page "${page.name}" needs a url, or give results_dir and a key for each page.`);
        }
        return { name: page.name, url: page.url ?? "", key: page.key ?? "" };
    });
    if (!input.sourcePath && !input.sourceData)
        throw new Error("Give the VPAT file.");
    // A chosen file's name may come with a folder, written either way; only the name is kept.
    const sourceName = input.sourceData ? win32.basename(input.sourceName ?? "") : basename(input.sourcePath);
    const parsed = await parseVendorAcr(input.sourceData
        ? { data: input.sourceData, name: sourceName, format: input.format }
        : { path: input.sourcePath, format: input.format });
    // With no row to set a result beside, there is nothing to compare. Rows that were found and not read still get Malimbe's results.
    if (!parsed.claims.length && !parsed.unread.length) {
        throw new Error(["No VPAT rows were found in this file. Malimbe looks for rows that start with a WCAG criterion or EN 301 549 clause number; a scanned file has no text to read.", ...parsed.problems].join("\n"));
    }
    const keys = resultsDir ? targets.map((p) => p.key) : pageKeys(targets.map((p) => p.name));
    const evidence = resultsDir
        ? { pages: loadAcrEvidence(resultsDir, targets), problems: [] }
        : await runAcrEvidence(targets);
    const decision = decideAcr({ pages: evidence.pages, enEdition: input.enEdition });
    const createdAt = new Date().toISOString();
    const axe = evidence.pages.map((p) => p.audit?.axe?.version).find(Boolean);
    const chrome = resultsDir ? undefined : await browserVersion();
    const engines = resultsDir
        ? [`Report built by Malimbe ${SERVER_VERSION}`, axe && `axe-core ${axe} in the saved results`]
        : [`Malimbe ${SERVER_VERSION}`, axe && `axe-core ${axe}`, chrome && `Chrome ${chrome} (headless)`];
    const folder = resultsDir
        ? `Saved results ${redacted ? "on this computer" : `in ${resolve(resultsDir)}`}`
        : `The folder .malimbeba/vendor-acr/${id}/ in the project`;
    const report = {
        id,
        title,
        productName: input.productName,
        ...(input.vendorProductVersion ? { vendorProductVersion: input.vendorProductVersion } : {}),
        ...(input.vendorReportDate ? { vendorReportDate: input.vendorReportDate } : {}),
        source: sourceName || "VPAT file",
        format: parsed.format,
        claims: parsed.claims,
        comparison: compareVendorAcr(parsed, decision, evidence.pages, keys),
        pages: evidence.pages.map((p) => (redacted ? { name: p.name } : { name: p.name, url: p.url })),
        testedOn: resultsDir ? savedTestDate(resultsDir, keys) : createdAt.slice(0, 10),
        engines: engines.filter(Boolean).join(", "),
        evidence: redacted ? `${folder}. Evidence files are not redacted; keep them on this computer.` : folder,
        problems: redacted ? evidence.problems.map((p) => p.replace(/https?:\/\/\S+/g, "[address withheld]")) : evidence.problems,
        ...(input.enEdition ? { enEdition: input.enEdition } : {}),
        ...(redacted ? { redacted: true } : {}),
        createdAt,
    };
    const rendered = renderVendorAcrReport(report, redact);
    if (!resultsDir) {
        const dir = resolve(vendorAcrDirectory(root), id);
        evidence.pages.forEach((page, i) => saveAcrEvidence(dir, keys[i], page, createdAt));
    }
    const written = writeVendorAcrReport(id, rendered, root);
    return { id, ...written, report, ...(pdf ? await printPdf(report, root) : {}) };
}
