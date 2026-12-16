// Maps everyday words ("searchable dropdown", "kebab menu") to a catalog
// component. Shared by the MCP tools and the guided browser view, so both
// resolve the same phrase the same way.
//
// No Node-only APIs: copied into ui/generated/ by scripts/build-ui-data.mjs.
import { CATALOG_INDEX, DESIGN_SYSTEM_COMPONENT } from "./catalog.js";
/** Phrase groups in priority order: the first group that matches wins. */
export const COMPONENT_PHRASES = [
    [["autocomplete", "typeahead", "type ahead", "search and pick", "searchable", "search select", "predictive", "suggest"], "combobox"],
    [["country picker", "country select"], "combobox"],
    [["date picker", "datepicker", "calendar", "choose a date", "pick a date"], "date picker"],
    [["dropdown", "drop down", "select box", "picker"], "listbox"],
    [["modal", "dialog", "popup", "pop up", "overlay", "lightbox", "confirm box", "confirmation"], "dialog"],
    [["kebab", "hamburger", "context menu", "actions menu", "overflow menu", "menu button", "three dot"], "menu button"],
    [["tabs", "tabbed", "tab bar", "tab panel"], "tabs"],
    [["accordion", "collapse", "collapsible", "expander", "faq", "disclosure", "show more"], "accordion"],
    [["tree grid", "treegrid", "nested table", "hierarchical table"], "tree grid"],
    [["data grid", "datagrid", "spreadsheet", "sortable table", "editable table", "table"], "grid"],
    [["tree", "file explorer", "folder view", "nested list", "hierarchy"], "tree view"],
    [["tooltip", "hint", "info bubble", "help bubble", "hover text"], "tooltip"],
    [["radio", "radio group", "choose one option"], "radio"],
    [["checkbox", "check box", "tick box", "opt in"], "checkbox"],
    [["text field", "text input", "input field", "form field", "search box", "email field", "text box"], "text input"],
    [["link", "anchor"], "link"],
    [["button", "cta", "submit"], "button"],
    [["design system", "component library", "set of components", "whole library"], DESIGN_SYSTEM_COMPONENT],
];
// Too broad to act on without a person confirming the choice: a pricing table
// is a native <table>, not an ARIA grid. The guided view shows its choice for
// confirmation, so it may use them; the MCP tools may not.
const AMBIGUOUS = new Set(["table", "hint", "hierarchy", "tree", "suggest", "collapse", "overlay", "confirmation", "calendar"]);
function normalize(text) {
    return text.toLowerCase().replace(/[-_\s]+/g, " ").trim();
}
function hasPhrase(text, phrase) {
    return new RegExp(`(^|[^a-z0-9])${phrase}s?([^a-z0-9]|$)`).test(text);
}
/** Best match for a phrase a person will confirm (the guided view). */
export function suggestComponent(text) {
    const t = normalize(text);
    return COMPONENT_PHRASES.find(([phrases]) => phrases.some((p) => hasPhrase(t, p)))?.[1];
}
/** Resolve the `component` argument: a catalog name, or everyday words for one. */
export function resolveComponentName(component) {
    const t = normalize(component);
    if (CATALOG_INDEX.has(t) || t === DESIGN_SYSTEM_COMPONENT)
        return t;
    return COMPONENT_PHRASES.find(([phrases]) => phrases.some((p) => !AMBIGUOUS.has(p) && hasPhrase(t, p)))?.[1];
}
/**
 * Infer a component from a free-text task. Returns one only when the task
 * names a single composite pattern: "a searchable dropdown" is a combobox, but
 * "a settings page with tabs and a date picker" stays general, because one
 * component's contract would hide the other's.
 */
export function inferComponentFromTask(task) {
    const t = normalize(task);
    const found = new Set(COMPONENT_PHRASES.filter(([phrases]) => phrases.some((p) => !AMBIGUOUS.has(p) && hasPhrase(t, p))).map(([, c]) => c));
    // "dropdown" and "picker" are the general word inside "searchable dropdown" and "date picker".
    if (found.has("combobox") || found.has("date picker"))
        found.delete("listbox");
    if (found.has("tree grid"))
        found.delete("grid");
    const composites = [...found].filter((c) => CATALOG_INDEX.get(c)?.hasContract);
    return composites.length === 1 ? composites[0] : undefined;
}
