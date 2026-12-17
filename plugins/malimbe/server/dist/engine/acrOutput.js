import { writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { acrToHtml } from "./acrHtml.js";
import { acrDirectory, decideDraft, saveAcrDraft } from "./acrStore.js";
import { htmlToPdf } from "./render.js";
/** Save the draft and write its report beside it: <id>.html always, <id>.pdf when a browser is available. */
export async function writeAcr(draft, opts = {}) {
    const root = opts.root ?? process.cwd();
    const decision = decideDraft(draft);
    const html = acrToHtml(draft, decision); // throws before anything is saved if a redacted term appears
    const draftPath = saveAcrDraft(draft, root);
    const htmlPath = resolve(acrDirectory(root), `${draft.id}.html`);
    writeFileSync(htmlPath, html, "utf8");
    if (!opts.pdf)
        return { decision, draftPath, html: htmlPath };
    const pdfPath = resolve(acrDirectory(root), `${draft.id}.pdf`);
    const printed = await htmlToPdf(html, pdfPath);
    return printed
        ? { decision, draftPath, html: htmlPath, pdf: pdfPath }
        : { decision, draftPath, html: htmlPath, pdfSkipped: "No browser available to print the PDF; run a11y_browser_check." };
}
