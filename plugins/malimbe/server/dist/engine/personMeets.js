/**
 * Rules whose own detail says what a person meets, and the words that mark that sentence.
 * A report quotes that sentence and never writes its own. A rule not listed has no such text.
 */
export const PERSON_TEXT = {
    "viewport-zoom": ["prevents users from zooming"],
    "placeholder-label": ["vanishes once the user types"],
    "aria-hidden-focusable": ["remain reachable while hidden from assistive tech"],
    "state-indicator-contrast": ["cannot tell which is selected", "hard to tell apart"],
    "focus-indicator-contrast": ["hard to see"],
    "non-text-contrast-choice": ["hard to see"],
    "non-text-contrast-boundary": ["hard to see"],
    "non-text-contrast-icon": ["hard to see"],
};
export function personMeets(finding) {
    const phrases = PERSON_TEXT[finding.ruleId];
    return phrases && finding.detail.split(/(?<=\.)\s+(?=[A-Z])/).find((s) => phrases.some((p) => s.includes(p)));
}
