import type { AcrDecision } from "./acr.js";
import type { AcrDraft } from "./acrStore.js";
export declare function acrToHtml(draft: AcrDraft, decision: AcrDecision): string;
export declare function acrToMarkdown(draft: AcrDraft, decision: AcrDecision, files?: {
    html?: string;
    pdf?: string;
}): string;
