import { existsSync } from "node:fs";
import { resolve } from "node:path";
import { z } from "zod";
import { ACR_LEVELS } from "../engine/acr.js";
import { loadAcrEvidence } from "../engine/acrEvidence.js";
import { acrToMarkdown } from "../engine/acrHtml.js";
import { writeAcr } from "../engine/acrOutput.js";
import { runAcrEvidence } from "../engine/acrRun.js";
import { ACR_SCHEMA_VERSION, acrDirectory, checkAcrId, decideDraft, loadAcrDraft, slugForAcr, withAcrOverride } from "../engine/acrStore.js";
import { browserVersion } from "../engine/render.js";
import { SERVER_VERSION } from "../constants.js";
const PageSchema = z.object({
    name: z.string().min(1).max(60).describe("Short page name used in remarks, e.g. 'homepage'."),
    url: z.string().min(1).optional().describe("The http(s) page to test live."),
    key: z.string().min(1).optional().describe("With results_dir: the <key> of saved <key>__a11y_audit_url.json etc."),
});
const BuildSchema = z
    .object({
    title: z.string().min(1).max(200).describe("Report title, e.g. 'Sample ACR: public university website'."),
    product_name: z.string().min(1).max(300).describe("'Name of Product/Version' in the report."),
    product_description: z.string().max(2000).optional(),
    contact: z.string().max(500).optional(),
    report_date: z.string().max(60).optional().describe("Leave out while the report is a draft."),
    manual_screen_reader: z.string().max(2000).optional().describe("Screen reader testing done, in the evaluator's words."),
    manual_other: z.string().max(2000).optional().describe("Other manual testing done, in the evaluator's words."),
    en_301_549: z.enum(["off", "4.1.1", "3.2.1"]).optional().describe("Add this EN 301 549 edition's International Edition table. Omit to keep an existing draft's edition; new drafts remain WCAG-only. Use 'off' to remove the EN table."),
    redact: z.array(z.string().min(2)).max(20).optional().describe("Names that must never appear in the report (the build stops if one does)."),
    pages: z.array(PageSchema).min(1).max(20).describe("The pages, in report order. Give url for a live run, or key with results_dir."),
    results_dir: z.string().optional().describe("Build from saved JSON results (<key>__a11y_audit_url.json, _keyboard, _reading_order, _status_messages) instead of loading the pages."),
    id: z.string().optional().describe("Draft id; default from the title. Rebuilding an existing id keeps its reviewer levels."),
    pdf: z.boolean().default(true).describe("Also print a tagged PDF (PDF/UA-1; needs a browser)."),
    response_format: z.enum(["markdown", "json"]).default("markdown"),
})
    .strict();
const SetLevelSchema = z
    .object({
    id: z.string().min(1).describe("The ACR draft id."),
    criterion: z.string().min(1).max(120).describe("WCAG criterion such as '1.1.1', or the EN row ID returned in the report such as 'en:4.1.1:9.1.1.1'."),
    level: z.enum([...ACR_LEVELS, "automatic"]).describe("The reviewer's level, or 'automatic' to go back to Malimbe's."),
    reason: z.string().max(2000).optional().describe("Required with a level: what the reviewer checked or why they decided differently."),
    reviewer: z.string().max(120).optional(),
    pdf: z.boolean().default(true),
    response_format: z.enum(["markdown", "json"]).default("markdown"),
})
    .strict();
function reply(draft, out, format, notes = []) {
    const payload = {
        id: draft.id, draft: out.draftPath, html: out.html, ...(out.pdf ? { pdf: out.pdf } : {}),
        ...(out.pdfSkipped ? { pdfSkipped: out.pdfSkipped } : {}), problems: draft.problems,
        summary: out.decision.summary, rows: out.decision.rows, ...(out.decision.en ? { en: out.decision.en } : {}),
    };
    const text = format === "json"
        ? JSON.stringify(payload, null, 2)
        : [acrToMarkdown(draft, out.decision, { html: out.html, pdf: out.pdf }), ...draft.problems.map((p) => `- Did not run: ${p}`), ...notes, out.pdfSkipped ?? ""]
            .filter(Boolean).join("\n\n");
    return { content: [{ type: "text", text }], structuredContent: payload };
}
async function evidenceFor(args) {
    if (args.results_dir) {
        const keys = args.pages.map((p) => {
            if (!p.key)
                throw new Error(`Page "${p.name}" needs a key when results_dir is given.`);
            return { key: p.key, name: p.name };
        });
        return { pages: loadAcrEvidence(args.results_dir, keys), problems: [], source: `saved results in ${resolve(args.results_dir)}` };
    }
    const targets = args.pages.map((p) => {
        if (!p.url)
            throw new Error(`Page "${p.name}" needs a url (or give results_dir and keys).`);
        return { name: p.name, url: p.url };
    });
    const run = await runAcrEvidence(targets);
    return { ...run, source: `live run of ${new Date().toISOString().slice(0, 16).replace("T", " ")} UTC` };
}
export function registerAcrTools(server) {
    server.registerTool("a11y_build_acr", {
        title: "Build an Accessibility Conformance Report (VPAT 2.5, WCAG 2.2 A/AA)",
        description: `Build a draft ACR in the VPAT 2.5 WCAG edition from Malimbe's own checks of 1 to 20 pages, and decide every criterion's Conformance Level from the same evidence its Remarks and Explanations are written from. Optionally set en_301_549 to "4.1.1" or "3.2.1" to include the EN 301 549 International Edition table; new drafts default to WCAG only, and "off" removes the EN table. EN clauses mapped to WCAG reuse the same decision; clauses without a matching Malimbe check stay Not Evaluated until a reviewer sets a level with a reason. EN overrides use the row ID from the report (for example, "en:4.1.1:9.1.1.1") and only apply when that edition is selected.

Per page it runs a11y_audit_url (browser: axe-core, Malimbe's rules, rendered checks), a11y_audit_keyboard, a11y_audit_reading_order and a11y_audit_status_messages; or, with results_dir, reads those tools' saved json results instead of loading the pages.

Levels: a WCAG failure on most pages = Does Not Support, on fewer = Partially Supports; a form or sign-in criterion with none on any page = Not Applicable (media criteria stay Not Evaluated: players loaded on click are not seen); a criterion no Malimbe check covers, or whose check did not run on every page = Not Evaluated; otherwise Supports (no known defects from the checks named). Review prompts never lower a level. Every level shows its basis: automated checks, a reviewer, W3C errata, or unassessed. EN rows can be reviewed with a11y_acr_set_level or in the ACR page in malimbeba-ui, which displays WCAG rows and rows from the selected EN edition. A clean automated result is necessary, not sufficient.

Writes .malimbeba/acr/<id>.json (draft), <id>.html and, with a browser, a tagged <id>.pdf that passes veraPDF's PDF/UA-1 checks (the machine-checkable part; a person still reads it with a screen reader).`,
        inputSchema: BuildSchema.shape,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, async (raw) => {
        const args = BuildSchema.parse(raw);
        const id = checkAcrId(args.id ?? slugForAcr(args.title));
        const previous = existsSync(resolve(acrDirectory(), `${id}.json`)) ? loadAcrDraft(id) : undefined;
        const evidence = await evidenceFor(args);
        const now = new Date().toISOString();
        const enEdition = args.en_301_549 === undefined
            ? previous?.enEdition
            : args.en_301_549 === "off" ? undefined : args.en_301_549;
        const draft = {
            schemaVersion: ACR_SCHEMA_VERSION, id, createdAt: previous?.createdAt ?? now, updatedAt: now,
            title: args.title, productName: args.product_name,
            productDescription: args.product_description ?? previous?.productDescription,
            contact: args.contact ?? previous?.contact, reportDate: args.report_date ?? previous?.reportDate,
            manualScreenReader: args.manual_screen_reader ?? previous?.manualScreenReader,
            manualOther: args.manual_other ?? previous?.manualOther, redact: args.redact ?? previous?.redact,
            malimbebaVersion: SERVER_VERSION, axeVersion: "axeVersion" in evidence ? evidence.axeVersion : evidence.pages.map((p) => p.audit?.axe?.version).find(Boolean),
            browserVersion: args.results_dir ? undefined : await browserVersion(),
            source: evidence.source, problems: evidence.problems, pages: evidence.pages, overrides: previous?.overrides ?? {},
            ...(enEdition ? { enEdition } : {}),
        };
        const out = await writeAcr(draft, { pdf: args.pdf });
        const kept = Object.keys(draft.overrides).length;
        const notes = [
            ...(kept ? [`Kept ${kept} reviewer level(s) from the earlier draft; they were decided on the earlier evidence, so check them.`] : []),
            ...(previous?.enEdition && previous.enEdition !== enEdition
                ? [`The EN edition changed from ${previous.enEdition} to ${enEdition ?? "off"}. Saved EN overrides are kept but only apply when their edition is selected.`]
                : []),
        ];
        return reply(draft, out, args.response_format, notes);
    });
    server.registerTool("a11y_acr_set_level", {
        title: "Set or clear a reviewer's conformance level in an ACR draft",
        description: `Record a reviewer's Conformance Level for one WCAG criterion or EN row in the selected edition of an ACR draft made by a11y_build_acr, with the reason, or set level 'automatic' to go back to Malimbe's level. For EN rows, use the row ID shown in the report. The report keeps Malimbe's automatic level beside the reviewer's and shows who decided. Only set a level the person reviewing the report gave you, in their words; never choose one yourself. Rewrites the draft's HTML (and PDF).`,
        inputSchema: SetLevelSchema.shape,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: true, openWorldHint: false },
    }, async (raw) => {
        const args = SetLevelSchema.parse(raw);
        const draft = loadAcrDraft(checkAcrId(args.id));
        if (args.criterion.startsWith("en:") && !decideDraft(draft).en?.rows.some((row) => row.criterion === args.criterion)) {
            throw new Error(`EN row "${args.criterion}" is not in this draft's selected edition.`);
        }
        if (args.level !== "automatic" && !args.reason?.trim())
            throw new Error("A reviewer's level needs a reason.");
        const next = args.level === "automatic"
            ? withAcrOverride(draft, args.criterion, null)
            : withAcrOverride(draft, args.criterion, { level: args.level, reason: args.reason, ...(args.reviewer ? { reviewer: args.reviewer } : {}) });
        const out = await writeAcr(next, { pdf: args.pdf });
        return reply(next, out, args.response_format);
    });
}
