// Which standards an audit reports against: WCAG, EN 301 549, or both (owner, 2026-12-23).
// No Node-only APIs: the UI imports the compiled file from ui/generated/, so the page, the audit
// prompt and the MCP tools name the standards the same way.
export const WCAG_ONLY = { wcag: true, en: null };
/** The editions Malimbe has the applicability tables for, newest first (the UI's default is the first). */
export const EN_EDITIONS = ["4.1.1", "3.2.1"];
export const EN_DOCUMENT = {
    "4.1.1": "EN 301 549 V4.1.1 (2026-09)",
    "3.2.1": "EN 301 549 V3.2.1 (2021-03)",
};
/** The WCAG version each edition's chapter 9 web clauses take their requirements from. */
export const EN_WCAG_VERSION = { "4.1.1": "2.2", "3.2.1": "2.1" };
/** Chapter titles, as each edition's own table of contents gives them (ETSI PDFs read 2026-12-23). */
export const EN_CHAPTERS = {
    "4.1.1": {
        "4": "Functional performance", "5": "Generic requirements", "6": "ICT supporting real-time bidirectional communication",
        "7": "ICT with video capabilities", "8": "Hardware", "9": "Web", "10": "Non-web documents", "11": "Non-web software",
        "12": "Information about products and services", "13": "ICT providing relay or emergency service access",
    },
    "3.2.1": {
        "4": "Functional performance", "5": "Generic requirements", "6": "ICT with two-way voice communication",
        "7": "ICT with video capabilities", "8": "Hardware", "9": "Web", "10": "Non-web documents", "11": "Software",
        "12": "Documentation and support services", "13": "ICT providing relay or emergency service access",
    },
};
function isEdition(x) {
    return x === "4.1.1" || x === "3.2.1";
}
/**
 * Reads the choice from tool arguments or the UI's request: `wcag` (default true) and
 * `en_301_549` ("off", "4.1.1" or "3.2.1"; default "off"). Refuses an unknown edition and a choice
 * of neither standard, rather than quietly auditing against something else.
 */
export function parseStandards(input) {
    const rawWcag = input?.wcag;
    if (rawWcag !== undefined && typeof rawWcag !== "boolean")
        throw new Error("wcag must be true or false.");
    const wcag = rawWcag ?? true;
    const rawEn = input?.en_301_549;
    if (rawEn !== undefined && rawEn !== null && rawEn !== "off" && !isEdition(rawEn)) {
        throw new Error(`en_301_549 must be "off", "4.1.1" or "3.2.1", not ${JSON.stringify(rawEn)}.`);
    }
    const en = isEdition(rawEn) ? rawEn : null;
    if (!wcag && !en)
        throw new Error("Choose at least one standard: WCAG, EN 301 549, or both.");
    return { wcag, en };
}
/** "WCAG 2.2 Level A and AA", "EN 301 549 V4.1.1 (2026-09) …", or both joined. */
export function standardsLabel(s, wcagLevel = "A and AA") {
    const w = `WCAG 2.2 Level ${wcagLevel}`;
    if (!s.en)
        return w;
    const e = `${EN_DOCUMENT[s.en]}, whose web clauses take WCAG ${EN_WCAG_VERSION[s.en]} Level A and AA`;
    return s.wcag ? `${w}, and ${e}` : e;
}
