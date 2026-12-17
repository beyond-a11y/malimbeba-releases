import { type AcrDecision, type AcrOverride, type AcrPageEvidence } from "./acr.js";
/**
 * ACR drafts, saved under .malimbeba/acr/<id>.json beside the audit evidence. A draft keeps
 * the per-page evidence and the reviewer's levels, never the decided rows: every load
 * decides again, so a level can only come from evidence or a reviewer's stated reason.
 */
export declare const ACR_SCHEMA_VERSION = 1;
export interface AcrDetails {
    /** Report title, e.g. "Sample ACR: public university website". */
    title: string;
    productName: string;
    productDescription?: string;
    reportDate?: string;
    contact?: string;
    /** Manual testing done or still to do, in the evaluator's words. */
    manualScreenReader?: string;
    manualOther?: string;
    /** Text to keep out of the report, e.g. a redacted client name (checked on every render). */
    redact?: string[];
}
export interface AcrDraft extends AcrDetails {
    schemaVersion: number;
    id: string;
    createdAt: string;
    updatedAt: string;
    malimbebaVersion: string;
    axeVersion?: string;
    browserVersion?: string;
    /** Where the evidence came from: "live run" or the folder of saved results. */
    source: string;
    /** Checks that failed or did not run during the evidence run, in plain words. */
    problems: string[];
    pages: AcrPageEvidence[];
    overrides: Record<string, AcrOverride>;
}
export declare function acrDirectory(root?: string): string;
export declare function checkAcrId(id: string): string;
export declare function slugForAcr(title: string): string;
export declare function saveAcrDraft(draft: AcrDraft, root?: string): string;
export declare function loadAcrDraft(id: string, root?: string): AcrDraft;
export declare function listAcrDrafts(root?: string): Array<Pick<AcrDraft, "id" | "title" | "updatedAt"> & {
    pages: number;
}>;
export declare function decideDraft(draft: AcrDraft): AcrDecision;
/** A copy of the draft with a reviewer's level set (or cleared with `null`). */
export declare function withAcrOverride(draft: AcrDraft, criterion: string, override: AcrOverride | null, now?: Date): AcrDraft;
/** A copy of the draft with report details changed. */
export declare function withAcrDetails(draft: AcrDraft, details: Partial<AcrDetails>, now?: Date): AcrDraft;
