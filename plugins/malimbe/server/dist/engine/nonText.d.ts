import type { Nominee } from "./extract.js";
import type { Finding, ReviewItem } from "../types.js";
/**
 * WCAG 1.4.11 checks that need pixels: focus indicators, icon-only
 * controls, and how selected and checked states look. Each reports a
 * failure only when screenshots show it; what screenshots cannot settle
 * becomes a review item for a person.
 */
export interface CheckOutcome {
    findings: Finding[];
    reviews: ReviewItem[];
}
/**
 * Focus indicators. The in-page pass nominates elements whose focus
 * outline is under 3:1, the colour of their own fill, or a box-shadow;
 * this screenshots each one unfocused and focused and counts pixels that
 * changed by at least 3:1. A nominee is reported only when fewer than
 * FOCUS_MIN_STRONG_PIXELS did (1.4.11 asks for a visible indicator, not a
 * size), so a state shown another way (a fill change, a ring on a child
 * element, seen on w3.org and ucla.edu) is not reported. Covered elements
 * are skipped: their screenshots would show the cover.
 */
export declare function confirmFocusContrast(page: any, nominees: Nominee[]): Promise<CheckOutcome>;
/**
 * Missing focus indicators (2.4.7). The in-page pass nominates controls whose
 * own CSS shows no outline or box-shadow when focused; this screenshots each
 * one unfocused and focused and reports it only when fewer than
 * FOCUS_MIN_STRONG_PIXELS changed by 3:1. A ring drawn by a wrapper
 * (:focus-within, seen on progressive.com) or by a pseudo-element is visible
 * in the screenshots, so it is not reported. Controls that cannot be
 * screenshot (covered, off screen) and those past the per-page limit go to review.
 */
export declare function confirmFocusVisible(page: any, nominees: Nominee[]): Promise<CheckOutcome>;
/**
 * Icon-only controls: a link or button whose only identification is its
 * graphic. The graphic is measured from a screenshot against the most
 * common colour round it (the control's fill or the page). An image still
 * loading is sent to review rather than judged.
 */
export declare function checkIconControls(page: any, nominees: Nominee[]): Promise<CheckOutcome>;
/**
 * Selected and checked states, without clicking: screenshot a selected
 * element and an unselected neighbour of the same kind, leave out the
 * words, and count pixels that differ by 3:1. A bold, underlined or italic
 * difference also passes. A difference made only by colour, under 3:1,
 * goes to review (it may also fail 1.4.1 Use of Color); no difference at
 * all fails, except for aria-current, which WCAG does not require to show.
 */
export declare function checkStateIndicators(page: any): Promise<CheckOutcome>;
/**
 * Checked states by clicking, for demo audits of the user's own code: each
 * custom toggle is screenshotted, clicked, screenshotted again and clicked
 * back. Fails when the click changed the checked state but fewer than
 * STATE_MIN_STRONG_PIXELS changed by 3:1. On a live site nothing is
 * clicked; the custom toggles found go to review instead.
 */
export declare function checkToggles(page: any, interactive: boolean): Promise<CheckOutcome>;
