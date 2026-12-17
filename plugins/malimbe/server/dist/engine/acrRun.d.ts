import type { AcrPageEvidence } from "./acr.js";
/**
 * Collect ACR evidence from live pages: per page, the same calls as a11y_audit_url (browser),
 * a11y_audit_keyboard, a11y_audit_reading_order and a11y_audit_status_messages. A check that
 * fails is left out and named in `problems`, so its criteria come out Not Evaluated rather
 * than passing. Nothing on a page is submitted; the status check clicks nothing.
 */
export interface AcrRunResult {
    pages: AcrPageEvidence[];
    problems: string[];
    axeVersion?: string;
}
export declare function runAcrEvidence(targets: ReadonlyArray<{
    name: string;
    url: string;
}>): Promise<AcrRunResult>;
