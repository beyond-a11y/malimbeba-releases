import type { Finding, ReviewItem } from "../types.js";
export interface ReflowOutcome {
    findings: Finding[];
    reviews: ReviewItem[];
    horizontalPage: boolean;
}
/**
 * Run the reflow check for the way the page scrolls. Changes the viewport,
 * so it runs after every other rendered check.
 */
export declare function runReflow(page: any): Promise<ReflowOutcome>;
