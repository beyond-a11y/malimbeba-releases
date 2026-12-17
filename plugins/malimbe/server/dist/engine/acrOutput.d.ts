import type { AcrDecision } from "./acr.js";
import { type AcrDraft } from "./acrStore.js";
export interface AcrWritten {
    decision: AcrDecision;
    draftPath: string;
    html: string;
    pdf?: string;
    /** Why no PDF was written, when asked for one. */
    pdfSkipped?: string;
}
/** Save the draft and write its report beside it: <id>.html always, <id>.pdf when a browser is available. */
export declare function writeAcr(draft: AcrDraft, opts?: {
    pdf?: boolean;
    root?: string;
}): Promise<AcrWritten>;
