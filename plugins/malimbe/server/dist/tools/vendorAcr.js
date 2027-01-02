import { z } from "zod";
import { runVendorAcrCheck } from "../engine/vendorAcrRun.js";
import { vendorAcrSummary } from "../engine/vendorAcrReport.js";
const PageSchema = z.object({
    name: z.string().min(1).max(60),
    url: z.string().min(1).optional(),
    key: z.string().min(1).optional(),
});
const Schema = z.object({
    title: z.string().min(1).max(200).default("Vendor VPAT comparison"),
    product_name: z.string().min(1).max(300).describe("The product or version named in this comparison."),
    vendor_product_version: z.string().max(300).optional(),
    vendor_report_date: z.string().max(60).optional(),
    source_path: z.string().min(1).describe("Path of the vendor VPAT file on this computer: HTML, DOCX or text PDF."),
    format: z.enum(["html", "docx", "pdf"]).optional(),
    en_301_549: z.enum(["off", "4.1.1", "3.2.1"]).default("off"),
    redact: z.array(z.string().min(2)).max(20).optional().describe("Names or terms that must never appear in the report."),
    pages: z.array(PageSchema).min(1).max(20),
    results_dir: z.string().optional().describe("Folder of saved Malimbe results; give each page its key."),
    id: z.string().optional().describe("Report id. Without it an earlier check is kept and the new one is numbered; giving an earlier id replaces that report."),
    response_format: z.enum(["markdown", "json"]).default("markdown"),
}).strict();
export function registerVendorAcrTool(server) {
    server.registerTool("a11y_check_vendor_acr", {
        title: "Check a vendor VPAT against Malimbe evidence",
        description: "Read a vendor VPAT file on this computer (HTML, DOCX, or text PDF) and compare its WCAG and optional EN 301 549 claims with Malimbe's ACR decisions for 1 to 20 pages of the product, checked live or from saved Malimbe results. A level it cannot read is never guessed: the row is listed with the reason, beside Malimbe's own result for that criterion where the row names one. The report also sums up what Malimbe found across every WCAG 2.2 Level A and AA criterion on the pages checked, including failures the VPAT does not mention; it gives no score and does not show the product is free of barriers. Scanned PDFs are not read. Writes a JSON report, an HTML report and, when a browser is available, a tagged PDF on this computer.",
        inputSchema: Schema.shape,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, async (raw) => {
        const args = Schema.parse(raw);
        const { id, json, html, pdf, pdfSkipped, report } = await runVendorAcrCheck({
            title: args.title,
            productName: args.product_name,
            vendorProductVersion: args.vendor_product_version,
            vendorReportDate: args.vendor_report_date,
            sourcePath: args.source_path,
            format: args.format,
            enEdition: args.en_301_549 === "off" ? undefined : args.en_301_549,
            redact: args.redact,
            pages: args.pages,
            resultsDir: args.results_dir,
            id: args.id,
        }, { pdf: true });
        const { rows, unparsed, withoutPersonText, product } = report.comparison;
        const summary = vendorAcrSummary(report);
        const unlisted = product.failing.filter((row) => row.vendorRow !== "read");
        const rowsOf = (count) => `${count} row${count === 1 ? "" : "s"}`;
        const text = args.response_format === "json"
            ? JSON.stringify({ id, json, html, pdf, pdfSkipped, testedOn: report.testedOn, summary, rows, unparsed, product, problems: report.problems }, null, 2)
            : [
                `# Vendor VPAT comparison: ${report.title}`,
                rows.length
                    ? `${rows.length} levels read from the VPAT and compared: ${summary.agree} agree, ${summary.differ} differ, ${summary.notEvaluated} not evaluated by Malimbe. ${rowsOf(unparsed.length)} could not be read.`
                    : `No conformance level could be read from this VPAT (${rowsOf(unparsed.length)} listed with the reason), so no level is compared. Malimbe's own results for the product follow.`,
                `In the product, on ${report.pages.length} page${report.pages.length === 1 ? "" : "s"}: failures in ${product.criteria.failing} of ${product.criteria.total} WCAG 2.2 Level A and AA criteria (${product.findings.total} findings); no defect found in ${product.criteria.noDefect}; ${product.criteria.notEvaluated} not evaluated, so they need a person.`,
                unlisted.length ? `Failing criteria with no level read from the VPAT: ${unlisted.map((row) => row.criterion).join(", ")}.` : "",
                product.unread.length ? `${rowsOf(product.unread.length)} whose level could not be read ${product.unread.length === 1 ? "has" : "have"} Malimbe's result beside ${product.unread.length === 1 ? "it" : "them"}, to compare by hand.` : "",
                `Where Malimbe found nothing, the report says "no defect found by the checks named". That does not show the vendor's claim holds, or that the product is free of barriers.`,
                withoutPersonText.length ? `${withoutPersonText.length} rules with failures have no text on what a person meets; the report lists them.` : "",
                `JSON: \`${json}\``,
                `HTML: \`${html}\``,
                pdf ? `PDF: \`${pdf}\`` : pdfSkipped,
                ...report.problems,
            ].filter(Boolean).join("\n\n");
        return { content: [{ type: "text", text }], structuredContent: { id, json, html, pdf, pdfSkipped, comparison: report.comparison, problems: report.problems } };
    });
}
