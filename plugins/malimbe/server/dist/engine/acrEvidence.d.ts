import type { Finding } from "../types.js";
import type { AcrPageEvidence } from "./acr.js";
/**
 * Turn Malimbe's own JSON results into ACR page evidence. The shapes are the `json`
 * responses of a11y_audit_url (browser mode), a11y_audit_keyboard, a11y_audit_reading_order
 * and a11y_audit_status_messages, so an ACR can be rebuilt from a saved run without
 * loading the site again.
 */
type Json = Record<string, unknown>;
export declare function auditEvidence(urlJson: Json): AcrPageEvidence["audit"] | undefined;
export declare function keyboardEvidence(j: Json): AcrPageEvidence["keyboard"] | undefined;
export declare function findingsEvidence(j: Json): {
    findings: Finding[];
} | undefined;
/**
 * Load page evidence from a folder of saved results named `<page>__<tool>.json`.
 * `pages` gives the order and the display name; when omitted, every page that has an
 * a11y_audit_url file is used, in name order.
 */
export declare function loadAcrEvidence(dir: string, pages?: ReadonlyArray<{
    key: string;
    name?: string;
}>): AcrPageEvidence[];
export {};
