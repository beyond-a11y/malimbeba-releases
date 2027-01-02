const AXE = "axe-core rules";
const RENDER = "Rendered check (browser mode)";
export const WCAG_COVERAGE = [
    { criterion: "1.1.1", name: "Non-text Content", level: "A", when: "always", automated: `${AXE}: missing alt text and names for images, image buttons, SVG, areas and objects.`, check: "Read each text alternative against its image: does it say what the image means here? Decorative images should have alt=\"\"." },
    { criterion: "1.2.1", name: "Audio-only and Video-only (Prerecorded)", level: "A", when: "media", automated: "Nothing.", check: "Give each audio-only clip a transcript, and each silent video a transcript or audio track." },
    { criterion: "1.2.2", name: "Captions (Prerecorded)", level: "A", when: "media", automated: `${AXE}: a <video> with no captions track.`, check: "Play each video: captions exist, are accurate and in sync, and include sounds that matter." },
    { criterion: "1.2.3", name: "Audio Description or Media Alternative (Prerecorded)", level: "A", when: "media", automated: "Nothing.", check: "Check that visual information in each video is described (audio description or a full text alternative)." },
    { criterion: "1.2.4", name: "Captions (Live)", level: "AA", when: "media", automated: "Nothing.", check: "If any media is live, check that it has live captions." },
    { criterion: "1.2.5", name: "Audio Description (Prerecorded)", level: "AA", when: "media", automated: "Nothing.", check: "Check that each prerecorded video has audio description of visual information not in the soundtrack." },
    { criterion: "1.3.1", name: "Info and Relationships", level: "A", when: "always", automated: `${AXE} for headings, lists, tables, labels, landmarks and ARIA structure; Malimbe's own markup rules.`, check: "Compare what is shown with what is coded: visual headings are headings, tables have headers, related fields are grouped, and nothing is conveyed by layout alone." },
    { criterion: "1.3.2", name: "Meaningful Sequence", level: "A", when: "always", automated: "a11y_audit_reading_order compares visual and DOM order (run it separately).", check: "Read the page in DOM order (a screen reader or styles off): does it still make sense?" },
    { criterion: "1.3.3", name: "Sensory Characteristics", level: "A", when: "always", automated: "Nothing.", check: "Look for instructions that rely only on shape, size, position or sound (\"click the round button on the right\")." },
    { criterion: "1.3.4", name: "Orientation", level: "AA", when: "always", automated: `${AXE}: CSS that locks orientation.`, check: "Rotate a phone or tablet: the page works in both portrait and landscape, unless one is essential." },
    { criterion: "1.3.5", name: "Identify Input Purpose", level: "AA", when: "forms", automated: `${AXE}: invalid autocomplete values.`, check: "Fields asking for the user's own details (name, email, address, phone) have the right autocomplete value." },
    { criterion: "1.4.1", name: "Use of Color", level: "A", when: "always", automated: `${AXE}: links told apart from text by colour alone; ${RENDER}: selected states marked only by colour go to review.`, check: "Look for information shown only by colour: required fields, errors, chart series, links, selected items." },
    { criterion: "1.4.2", name: "Audio Control", level: "A", when: "media", automated: `${AXE}: media set to autoplay with sound.`, check: "Any sound that plays on its own for more than 3 seconds can be paused or muted." },
    { criterion: "1.4.3", name: "Contrast (Minimum)", level: "AA", when: "always", automated: `${AXE} and ${RENDER.toLowerCase()} of text against its computed background.`, check: "Text over images, gradients or video, and text in states the scan did not see (hover, error), reaches 4.5:1 (3:1 for large text). Disabled controls and logos are exempt." },
    { criterion: "1.4.4", name: "Resize Text", level: "AA", when: "always", automated: `${AXE}: zoom blocked by the viewport meta tag.`, check: "Zoom the browser to 200%: no text is cut off, overlapped or lost." },
    { criterion: "1.4.5", name: "Images of Text", level: "AA", when: "always", automated: "Nothing.", check: "Look for pictures of text (banners, buttons, quotes) that could be real text. Logos are exempt." },
    { criterion: "1.4.10", name: "Reflow", level: "AA", when: "always", automated: `${RENDER}: content wider than 320 CSS px; for pages laid out to scroll horizontally, taller than 256 CSS px. Regions that scroll sideways are listed for review.`, check: "Zoom a 1280 px window to 400%: everything can be read and used without scrolling in two directions. Check menus, dialogs and states the scan did not open." },
    { criterion: "1.4.11", name: "Non-text Contrast", level: "AA", when: "always", automated: `${RENDER}: field and custom checkbox/radio boundaries, focus indicators (from screenshots), icon-only controls (from screenshots), selected states (compared with an unselected neighbour), and in demo audits checked states (by clicking).`, check: "Check graphics that carry meaning (charts, diagrams, informative icons) and the states the scan did not see (hover, open menus, error states): each part needed to understand it has 3:1 against its neighbours." },
    { criterion: "1.4.12", name: "Text Spacing", level: "AA", when: "always", automated: `${AXE}: inline styles that block text spacing.`, check: "Apply the text-spacing bookmarklet (line height 1.5, paragraph spacing 2, letter 0.12, word 0.16): no text is cut off or overlaps." },
    { criterion: "1.4.13", name: "Content on Hover or Focus", level: "AA", when: "always", automated: "Nothing.", check: "For each tooltip or pop-up shown on hover or focus: Esc closes it, the pointer can move onto it, and it stays until dismissed." },
    { criterion: "2.1.1", name: "Keyboard", level: "A", when: "always", automated: "a11y_audit_keyboard walks the page with Tab (run it separately); axe flags some scrollable regions and frames focus cannot reach.", check: "Use every control with the keyboard alone, including menus, sliders, drag-and-drop and custom widgets." },
    { criterion: "2.1.2", name: "No Keyboard Trap", level: "A", when: "always", automated: "a11y_audit_keyboard reports focus held in a layer (run it separately).", check: "Tab into and out of every widget, dialog and embedded frame." },
    { criterion: "2.1.4", name: "Character Key Shortcuts", level: "A", when: "always", automated: "Nothing.", check: "If single-key shortcuts exist, they can be turned off or remapped, or work only on focus." },
    { criterion: "2.2.1", name: "Timing Adjustable", level: "A", when: "always", automated: `${AXE}: meta refresh with a delay.`, check: "Any time limit (session timeout, timed quiz) can be turned off, adjusted or extended." },
    { criterion: "2.2.2", name: "Pause, Stop, Hide", level: "A", when: "always", automated: `${AXE}: <marquee> and <blink>.`, check: "Anything that moves, blinks, scrolls or updates on its own for more than 5 seconds (carousels, tickers, animations) can be paused, stopped or hidden." },
    { criterion: "2.3.1", name: "Three Flashes or Below Threshold", level: "A", when: "always", automated: "Nothing.", check: "Nothing flashes more than three times a second." },
    { criterion: "2.4.1", name: "Bypass Blocks", level: "A", when: "always", automated: `${AXE}: a skip link, landmark or heading to bypass repeated content.`, check: "Use the skip link or landmarks: they reach the main content." },
    { criterion: "2.4.2", name: "Page Titled", level: "A", when: "always", automated: `${AXE}: missing title.`, check: "The title says what the page is and is unique within the site." },
    { criterion: "2.4.3", name: "Focus Order", level: "A", when: "always", automated: "a11y_audit_keyboard compares Tab order with visual order (run it separately).", check: "Tab through the page: the order follows the meaning, and focus moves sensibly into and out of dialogs." },
    { criterion: "2.4.4", name: "Link Purpose (In Context)", level: "A", when: "always", automated: `${AXE}: links with no name.`, check: "Each link's purpose is clear from its text or its sentence (no unexplained \"click here\")." },
    { criterion: "2.4.5", name: "Multiple Ways", level: "AA", when: "always", automated: "Nothing.", check: "The site offers more than one way to find pages (navigation, search, sitemap)." },
    { criterion: "2.4.6", name: "Headings and Labels", level: "AA", when: "always", automated: `${AXE}: empty headings.`, check: "Headings and labels describe their topic or purpose." },
    { criterion: "2.4.7", name: "Focus Visible", level: "AA", when: "always", automated: `${RENDER}: controls with no outline or box-shadow when focused.`, check: "Tab through the page: every focused control shows where focus is." },
    { criterion: "2.4.11", name: "Focus Not Obscured (Minimum)", level: "AA", when: "always", automated: "Nothing.", check: "Tab through the page: sticky headers, footers, cookie banners and chat widgets never hide the focused control entirely." },
    { criterion: "2.5.1", name: "Pointer Gestures", level: "A", when: "always", automated: "Nothing.", check: "Anything done with a multi-point or path gesture (pinch, swipe) can also be done with a single tap or click." },
    { criterion: "2.5.2", name: "Pointer Cancellation", level: "A", when: "always", automated: "Nothing.", check: "Actions happen on release, not on press, or can be aborted by moving away." },
    { criterion: "2.5.3", name: "Label in Name", level: "A", when: "always", automated: `${AXE}: accessible names that do not contain the visible label.`, check: "For controls with images of text or unusual labels, the spoken name starts with the visible words." },
    { criterion: "2.5.4", name: "Motion Actuation", level: "A", when: "always", automated: "Nothing.", check: "Anything triggered by shaking or tilting can also be done with a control, and motion can be turned off." },
    { criterion: "2.5.7", name: "Dragging Movements", level: "AA", when: "always", automated: "Nothing.", check: "Anything done by dragging (sliders, sortable lists, maps) can also be done with single clicks or taps." },
    { criterion: "2.5.8", name: "Target Size (Minimum)", level: "AA", when: "always", automated: `${AXE} and ${RENDER.toLowerCase()}: targets under 24×24 CSS px without enough spacing.`, check: "Decide the exceptions the scan cannot: an equivalent larger control, a size set by the browser, or a size that is essential." },
    { criterion: "3.1.1", name: "Language of Page", level: "A", when: "always", automated: `${AXE}: missing or invalid lang.`, check: "The lang attribute names the page's main language." },
    { criterion: "3.1.2", name: "Language of Parts", level: "AA", when: "always", automated: `${AXE}: invalid lang values.`, check: "Passages in another language carry their own lang attribute." },
    { criterion: "3.2.1", name: "On Focus", level: "A", when: "always", automated: "Nothing.", check: "Tabbing to a control never submits a form, opens a window or moves focus by itself." },
    { criterion: "3.2.2", name: "On Input", level: "A", when: "always", automated: "Nothing.", check: "Choosing an option or typing never changes the page or submits without warning." },
    { criterion: "3.2.3", name: "Consistent Navigation", level: "AA", when: "always", automated: "a11y_consistency_check compares navigation across pages (run it separately).", check: "Navigation repeated across pages stays in the same order." },
    { criterion: "3.2.4", name: "Consistent Identification", level: "AA", when: "always", automated: "a11y_consistency_check compares names of repeated components (run it separately).", check: "Things that do the same job are named the same way across pages." },
    { criterion: "3.2.6", name: "Consistent Help", level: "A", when: "always", automated: "Nothing.", check: "Help (contact details, chat, a help page) appears in the same place on every page that has it." },
    { criterion: "3.3.1", name: "Error Identification", level: "A", when: "forms", automated: "Nothing (the scan does not submit forms).", check: "Submit each form with mistakes: every error is named in text and the field is identified." },
    { criterion: "3.3.2", name: "Labels or Instructions", level: "A", when: "forms", automated: `${AXE}: fields with no label (axe files it under 4.1.2).`, check: "Each field's label and instructions say what to enter and in what format." },
    { criterion: "3.3.3", name: "Error Suggestion", level: "AA", when: "forms", automated: "Nothing (the scan does not submit forms).", check: "Error messages say how to fix the mistake, when that is known." },
    { criterion: "3.3.4", name: "Error Prevention (Legal, Financial, Data)", level: "AA", when: "forms", automated: "Nothing.", check: "Submissions with legal or financial effect, or that change stored data, can be reviewed, corrected or reversed." },
    { criterion: "3.3.7", name: "Redundant Entry", level: "A", when: "forms", automated: "Nothing.", check: "In a multi-step process, information already given is filled in or selectable, not asked for again." },
    { criterion: "3.3.8", name: "Accessible Authentication (Minimum)", level: "AA", when: "auth", automated: "Nothing.", check: "Signing in needs no memory or puzzle test (allow paste and password managers; no image or text puzzles without an alternative)." },
    { criterion: "4.1.2", name: "Name, Role, Value", level: "A", when: "always", automated: `${AXE}: names, roles, states and ARIA validity of controls.`, check: "Operate custom widgets with a screen reader: name, role and state are announced and update." },
    { criterion: "4.1.3", name: "Status Messages", level: "AA", when: "always", automated: "a11y_audit_status_messages and a11y_audit_announcements watch for live updates (run them separately).", check: "Messages like \"added to cart\" or \"3 results\" are announced without moving focus." },
];
const NONE = [];
export const CHECKS_BY_CRITERION = {
    "1.1.1": ["axe"], "1.2.1": NONE, "1.2.2": ["axe"], "1.2.3": NONE, "1.2.4": NONE, "1.2.5": NONE,
    "1.3.1": ["axe"], "1.3.2": ["readingOrder"], "1.3.3": NONE, "1.3.4": ["axe"], "1.3.5": ["axe"],
    "1.4.1": ["axe", "rendered"], "1.4.2": ["axe"], "1.4.3": ["axe", "rendered"], "1.4.4": ["axe"], "1.4.5": NONE,
    "1.4.10": ["rendered"], "1.4.11": ["rendered"], "1.4.12": ["axe"], "1.4.13": NONE,
    "2.1.1": ["keyboard"], "2.1.2": ["keyboard"], "2.1.4": NONE, "2.2.1": ["axe"], "2.2.2": ["axe"], "2.3.1": NONE,
    "2.4.1": ["axe"], "2.4.2": ["axe"], "2.4.3": ["keyboard"], "2.4.4": ["axe"], "2.4.5": NONE, "2.4.6": ["axe"],
    "2.4.7": ["rendered"], "2.4.11": NONE, "2.5.1": NONE, "2.5.2": NONE, "2.5.3": ["axe"], "2.5.4": NONE,
    "2.5.7": NONE, "2.5.8": ["axe", "rendered"], "3.1.1": ["axe"], "3.1.2": ["axe"],
    "3.2.1": NONE, "3.2.2": NONE, "3.2.3": ["consistency"], "3.2.4": ["consistency"], "3.2.6": NONE,
    "3.3.1": NONE, "3.3.2": ["axe"], "3.3.3": NONE, "3.3.4": NONE, "3.3.7": NONE, "3.3.8": NONE,
    "4.1.2": ["axe"], "4.1.3": ["statusMessages"],
};
/** The coverage entry for a criterion, or undefined for one not in WCAG 2.2 A/AA. */
export function coverageFor(criterion) {
    return WCAG_COVERAGE.find((c) => c.criterion === criterion);
}
/**
 * The criteria a person must still check on this page. Without facts (no
 * browser rendered the page) relevance is unknown, so every criterion is listed.
 */
export function humanChecksFor(facts) {
    const applies = (w) => {
        if (!facts || !facts.rendered || w === "always")
            return true;
        if (w === "media")
            return facts.media;
        if (w === "forms")
            return facts.forms;
        return facts.passwordField;
    };
    return WCAG_COVERAGE.filter((c) => applies(c.when)).map(({ criterion, name, level, automated, check }) => ({ criterion, name, level, automated, check }));
}
/** Merge facts from several pages (a crawl): a criterion applies if it applies anywhere. */
export function mergeFacts(all) {
    const known = all.filter((f) => !!f && f.rendered);
    if (!known.length || known.length < all.length)
        return undefined;
    return {
        rendered: true,
        media: known.some((f) => f.media),
        forms: known.some((f) => f.forms),
        passwordField: known.some((f) => f.passwordField),
        graphics: known.reduce((n, f) => n + f.graphics, 0),
        videoCount: known.reduce((n, f) => n + (f.videoCount ?? 0), 0),
        captionedVideoCount: known.reduce((n, f) => n + (f.captionedVideoCount ?? 0), 0),
        videoControlsCount: known.reduce((n, f) => n + (f.videoControlsCount ?? 0), 0),
    };
}
const UNDERSTANDING = "https://www.w3.org/WAI/WCAG22/Understanding/";
/** Link to the W3C Understanding document for a criterion. */
export function understandingUrl(criterion) {
    const c = WCAG_COVERAGE.find((x) => x.criterion === criterion);
    if (!c)
        return `${UNDERSTANDING}`;
    const slug = c.name.toLowerCase().replace(/\(|\)|,/g, "").replace(/\s+/g, "-");
    return `${UNDERSTANDING}${slug}.html`;
}
