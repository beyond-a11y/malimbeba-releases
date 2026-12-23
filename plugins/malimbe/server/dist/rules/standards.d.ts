export type EnEdition = "4.1.1" | "3.2.1";
export interface Standards {
    /** Report against WCAG 2.2. */
    wcag: boolean;
    /** Report against this edition of EN 301 549, or not at all. */
    en: EnEdition | null;
}
export declare const WCAG_ONLY: Standards;
/** The editions Malimbe has the applicability tables for, newest first (the UI's default is the first). */
export declare const EN_EDITIONS: readonly EnEdition[];
export declare const EN_DOCUMENT: Record<EnEdition, string>;
/** The WCAG version each edition's chapter 9 web clauses take their requirements from. */
export declare const EN_WCAG_VERSION: Record<EnEdition, string>;
/** Chapter titles, as each edition's own table of contents gives them (ETSI PDFs read 2026-12-23). */
export declare const EN_CHAPTERS: Record<EnEdition, Record<string, string>>;
/**
 * Reads the choice from tool arguments or the UI's request: `wcag` (default true) and
 * `en_301_549` ("off", "4.1.1" or "3.2.1"; default "off"). Refuses an unknown edition and a choice
 * of neither standard, rather than quietly auditing against something else.
 */
export declare function parseStandards(input?: {
    wcag?: unknown;
    en_301_549?: unknown;
}): Standards;
/** "WCAG 2.2 Level A and AA", "EN 301 549 V4.1.1 (2026-09) …", or both joined. */
export declare function standardsLabel(s: Standards, wcagLevel?: string): string;
