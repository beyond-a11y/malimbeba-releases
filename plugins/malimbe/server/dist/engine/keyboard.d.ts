import { type OrderMismatch } from "./visualOrder.js";
import type { Finding } from "../types.js";
/** A dialog layer that held Tab focus in a cycle during the walk. */
export interface FocusLayer {
    selector: string;
    label: string;
    role: string;
    /** The layer's aria-modal attribute as written (null when absent). */
    ariaModal: string | null;
    /** Distinct focus stops Tab cycled through inside it. */
    controlsInCycle: number;
    /** Escape closed it. When false, the walk hid it to check the page behind it. */
    escapeClosed: boolean;
}
export interface KeyboardWalkResult {
    url: string;
    /** Candidates matching FOCUSABLE_SELECTOR, visible, enabled, not aria-hidden/inert. */
    expectedCount: number;
    /** Of those, how many the Tab walk actually landed on. */
    reachedCount: number;
    /** Candidates never focused. When `incomplete`, these were not reached before the walk stopped -- not proven unreachable. */
    unreachable: Array<{
        selector: string;
        snippet: string;
    }>;
    trapped: boolean;
    trapAt?: string;
    /** Tab presses actually issued before stopping (natural end, trap, or a limit). */
    steps: number;
    /** Stopped before a natural end (step cap, or a long run of focus on unmarked elements) -- a lower bound, not exhaustive. */
    incomplete: boolean;
    /** Why an incomplete walk stopped. */
    stopReason?: string;
    /** Dialog layers that held focus in a cycle (a consent banner, a modal) and how the walk got past them. */
    layers: FocusLayer[];
    orderMismatches: OrderMismatch[];
    findings: Finding[];
    error?: string;
}
/**
 * Drive real Tab/Shift+Tab key presses through a rendered page and report
 * what a keyboard-only user would actually experience: elements that are
 * visible and enabled but never reached, a Tab sequence that loops without
 * making progress (a trap), a dialog layer that holds focus until it is
 * dismissed, and focus order that jumps backward against the visual layout
 * (WCAG 2.4.3-adjacent heuristic -- flagged for review, not asserted as a
 * hard failure, since some backward jumps are intentional, e.g. a "skip to
 * content" link).
 */
export declare function runKeyboardWalkthrough(url: string, opts?: {
    maxSteps?: number;
}): Promise<KeyboardWalkResult>;
