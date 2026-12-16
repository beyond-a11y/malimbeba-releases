import type { Finding, PageFacts, ReviewItem } from "../types.js";
/** A finding the in-page pass suspects, to be confirmed or dropped from pixels by nonText.ts. */
export interface Nominee {
    /** Index into window.__a11yMarks[kind]. */
    index: number;
    finding: Finding;
}
export interface ExtractOutcome {
    /** Flattened HTML: shadow roots inlined so the static ruleset can see web components. */
    html: string;
    findings: Finding[];
    reviews: ReviewItem[];
    focusNominees: Nominee[];
    /** Controls whose own CSS shows no focus outline or box-shadow; confirmed from screenshots (2.4.7). */
    focusVisibleNominees: Nominee[];
    iconNominees: Nominee[];
    facts: PageFacts;
}
/** Run the main in-page pass on a rendered page. */
export declare function runExtract(page: any): Promise<ExtractOutcome>;
