/**
 * What an HTML file itself says about text that a browser would not show as written: an element
 * that hides or strikes its content, by its tag, its attributes, its inline style, or a rule of a
 * `<style>` block in the file, and a rule that puts generated text before or after an element.
 * Rules are matched on the safe side: a rule counts for every element that its last compound
 * selector could match, whatever the rest of the selector, its media query or a later rule says,
 * and a declaration counts wherever it stands in its block, whatever is declared after it. Of what
 * stands in brackets only `:where()`, `:is()` and `:has(> child)` narrow that. An external
 * stylesheet and a script are not read.
 */
import { attributeOf, childElements, elementsIn, hasAttribute, parentOf, tagOf, textIn } from "./vendorAcrHtmlTree.js";
const STRUCK_ELEMENTS = new Set(["s", "strike", "del"]);
/** Elements whose content a browser does not show. `noscript` is shown only where scripts are off; `noembed` and `noframes` never. */
const UNSHOWN_ELEMENTS = new Set(["template", "noscript", "noembed", "noframes", "script", "style", "datalist"]);
/** Attributes that keep an element off the page until a script or a click shows it. */
const UNSHOWN_ATTRIBUTES = ["hidden", "popover"];
/** Elements whose content is shown only while they are open. */
const OPENED_ELEMENTS = new Set(["details", "dialog"]);
/** Elements that show a picture or a form field's value, which the file's text does not hold. */
const PICTURE_ELEMENTS = new Set(["img", "svg", "picture", "canvas", "object", "embed", "video", "audio", "iframe", "input", "select", "textarea"]);
/** No size or no opacity at all: "0", "0px", "0.0em", "0%". */
const ZERO = /^[+-]?(?:0+(?:\.0*)?|\.0+)[a-z%]*$/;
/** A place at least a hundred units off the page's edge: "-999px", "-9999em", "-100vw". */
const FAR_OFF = /^-\d{3,}/;
/** A colour with no opacity: "transparent", "rgba(0, 0, 0, 0)", "rgb(0 0 0 / 0%)", "#0000", "#00000000". */
const CLEAR_COLOUR = /^(?:transparent|(?:rgb|hsl)a?\((?:[^,)]+,){3}\s*0(?:\.0+)?%?\s*\)|(?:rgb|hsl)a?\([^)/]*\/\s*0(?:\.0+)?%?\s*\)|#[0-9a-f]{3}0|#[0-9a-f]{6}00)$/;
/** White, the colour of a page with no background of its own. */
const WHITE = /^(?:white|#fff|#ffff|#ffffff|#ffffffff|rgba?\(\s*255\s*[, ]\s*255\s*[, ]\s*255\s*(?:[,/]\s*(?:1(?:\.0+)?|100%)\s*)?\))$/;
/** Declarations after which an element's text is not seen, though the element keeps its place. */
const UNSEEN = [
    ["visibility", /^(?:hidden|collapse)$/],
    ["opacity", ZERO],
    ["font-size", ZERO],
    ["content-visibility", /^hidden$/],
    ["color", CLEAR_COLOUR],
    ["clip", /^(?!(?:auto|inherit|initial|unset)$)./],
    ["clip-path", /^(?!(?:none|inherit|initial|unset)$)./],
    ["transform", /scale(?:x|y|3d)?\(\s*0(?:\.0+)?\s*[,)]|translate(?:x|y|3d)?\(\s*-\d{3,}/],
    ...["left", "right", "top", "bottom", "margin-left", "margin-top", "text-indent"].map((property) => [property, FAR_OFF]),
];
const SIZES = ["height", "max-height", "width", "max-width"];
const OVERFLOWS = ["overflow", "overflow-x", "overflow-y"];
const BACKGROUNDS = ["background", "background-color", "background-image"];
/** At-rules whose blocks are not rules for elements: "0%" in `@keyframes` is not a selector. */
const NOT_ELEMENT_RULES = /^@(?:-\w+-)?(?:keyframes|font-face|page|counter-style|property|font-feature-values|font-palette-values)\b/i;
/** The start of a pseudo-element: what is drawn before, after or over an element's text, not the element. */
const PSEUDO_ELEMENT = /^(?:::|:(?:before|after|first-line|first-letter)\b)/i;
/** The pseudo-elements that hold generated text. */
const GENERATED = /^:+(?:before|after|marker)\b/i;
/** A `content` value that puts nothing on the page: a keyword for none, or strings with at most white space in them. */
const NO_CONTENT = /^(?:none|normal|inherit|initial|unset|revert|revert-layer|(?:(["'])\s*\1\s*)+)?$/;
/** A selector longer than this after `&` is written out is matched without what `&` stands for. */
const MAX_SELECTOR = 20_000;
/** Where an escaped character of a selector (`.md\:hidden`) is kept until the selector is taken apart: the private use area. */
const ESCAPED_AT = 0xe000;
const ESCAPED_TO = 0xf8ff;
const NAME = `[^\\s.#:\\[\\]>+~,*&]+`;
/** Pseudo-classes that stand for a list of selectors: the element is one of those. */
const LISTS = /^(?:where|is|matches|-webkit-any|-moz-any)$/i;
/** How deep brackets inside brackets are read; deeper ones narrow nothing. */
const MAX_NESTING = 8;
const COMBINATOR = /[\s>+~]/;
/** A character a CSS name is written with. */
const NAME_CHARACTER = /[-\w\u00a0-\uffff]/;
/** A compound selector in which Malimbe knows every part: a tag or `*`, then classes, ids, attributes and pseudo-classes. */
const READABLE_COMPOUND = /^(?:\*|[-\w\u00a0-\uffff]+)?(?:[.#][-\w\u00a0-\uffff]+|\[[\w-]*\]|:[\w-]+)*$/;
/** Where the quoted string that opens at `open` ends: at its closing quote, before the end of its line, or at the end of the text. */
function stringEnd(text, open) {
    for (let i = open + 1; i < text.length; i++) {
        const c = text[i];
        if (c === "\\")
            i += 1;
        else if (c === text[open])
            return i;
        else if (c === "\n" || c === "\r" || c === "\f")
            return i - 1;
    }
    return text.length;
}
/** CSS without its comments: each becomes a space. A comment mark inside a quoted string is text. */
function withoutComments(css) {
    const kept = [];
    let from = 0;
    for (let i = 0; i < css.length; i++) {
        const c = css[i];
        if (c === "\\")
            i += 1;
        else if (c === "\"" || c === "'")
            i = stringEnd(css, i);
        else if (c === "/" && css[i + 1] === "*") {
            kept.push(css.slice(from, i));
            const end = css.indexOf("*/", i + 2);
            if (end < 0)
                return kept.join(" ");
            from = end + 2;
            i = end + 1;
        }
    }
    kept.push(css.slice(from));
    return kept.join(" ");
}
/**
 * A style sheet without the `<!--` and `-->` that old pages, and Word's export, wrap it in: a
 * browser skips them. Inside a quoted string, or at the end of a name (`a--`), they are text.
 */
function withoutWrapperMarks(css) {
    const kept = [];
    let from = 0;
    for (let i = 0; i < css.length; i++) {
        const c = css[i];
        if (c === "\\")
            i += 1;
        else if (c === "\"" || c === "'")
            i = stringEnd(css, i);
        else if (css.startsWith("<!--", i) || (css.startsWith("-->", i) && !NAME_CHARACTER.test(css[i - 1] ?? ""))) {
            kept.push(css.slice(from, i));
            from = i + (c === "<" ? 4 : 3);
            i = from - 1;
        }
    }
    kept.push(css.slice(from));
    return kept.join(" ");
}
/**
 * A style attribute's or a rule's declarations, in lower case and without comments or `!important`.
 * Every value a property is given is kept: a browser drops a later value it does not know, so an
 * earlier one may be the one that counts.
 */
function declarationsOf(css) {
    const found = new Map();
    for (const part of withoutComments(css).split(";")) {
        const at = part.indexOf(":");
        if (at <= 0)
            continue;
        const property = part.slice(0, at).trim().toLowerCase();
        const value = part.slice(at + 1).replace(/!\s*important\s*$/i, "").trim().toLowerCase();
        const values = found.get(property);
        if (values)
            values.push(value);
        else
            found.set(property, [value]);
    }
    return found;
}
/** True when one of the values the block gives `property` passes `test`. */
const says = (style, property, test) => (style.get(property) ?? []).some(test);
/** What a set of declarations does to the text of the element it is for. */
function doubtIn(style) {
    if (["text-decoration", "text-decoration-line"].some((property) => says(style, property, (value) => value.includes("line-through"))))
        return "struck";
    if (says(style, "display", (value) => value === "none"))
        return "gone";
    if (UNSEEN.some(([property, unseen]) => says(style, property, (value) => unseen.test(value))))
        return "unseen";
    // A box of no height or width shows no text only when it also cuts off what does not fit.
    const noSize = SIZES.some((property) => says(style, property, (value) => ZERO.test(value)));
    return noSize && OVERFLOWS.some((property) => says(style, property, (value) => /^(?:hidden|clip)\b/.test(value))) ? "unseen" : undefined;
}
const isPaint = (value) => !/^(?:none|inherit|initial|unset)?$/.test(value) && !WHITE.test(value) && !CLEAR_COLOUR.test(value);
/** True when the declarations give the element a background that white text would show on: a property whose every value is one. */
const paints = (style) => BACKGROUNDS.some((property) => style.has(property) && (style.get(property) ?? []).every(isPaint));
/** True when the declarations put generated text (or a picture) on the page. */
const addsContent = (style) => says(style, "content", (value) => !NO_CONTENT.test(value));
/** A selector list without what stands in brackets: `:not(.x)` and `[title="a.b"]` name no class of the element itself. */
function bare(selectors) {
    let out = "";
    let round = 0;
    let square = -1;
    for (let i = 0; i < selectors.length; i++) {
        const c = selectors[i];
        if (c === "\\" && i + 1 < selectors.length) {
            const code = selectors.charCodeAt(++i);
            if (round === 0 && square < 0)
                out += String.fromCharCode(ESCAPED_AT + code <= ESCAPED_TO ? ESCAPED_AT + code : code);
        }
        else if (square >= 0) {
            if (c === "]") {
                out += `[${/^\s*([\w-]+)/.exec(selectors.slice(square, i))?.[1] ?? ""}]`;
                square = -1;
            }
        }
        else if (c === "(")
            round += 1;
        else if (c === ")")
            round = Math.max(0, round - 1);
        else if (round > 0)
            continue;
        else if (c === "[")
            square = i + 1;
        else
            out += c;
    }
    return out;
}
/** Where the bracket that opens at `open` closes: the end of the text when it does not. */
function closeOf(text, open) {
    let depth = 0;
    for (let i = open; i < text.length; i++) {
        const c = text[i];
        if (c === "\\")
            i += 1;
        else if (c === "\"" || c === "'") {
            const end = text.indexOf(c, i + 1);
            i = end < 0 ? text.length : end;
        }
        else if (c === "(" || c === "[")
            depth += 1;
        else if ((c === ")" || c === "]") && --depth <= 0)
            return i;
    }
    return text.length;
}
/** The pieces of a selector between the separators that stand outside every bracket. */
function outside(text, separator) {
    const pieces = [];
    let from = 0;
    for (let i = 0; i < text.length; i++) {
        const c = text[i];
        if (c === "\\")
            i += 1;
        else if (c === "(" || c === "[")
            i = closeOf(text, i);
        else if (separator.test(c)) {
            pieces.push(text.slice(from, i));
            from = i + 1;
        }
    }
    return [...pieces, text.slice(from)];
}
/** The pseudo-classes of one compound selector that take brackets, each with what stands in them. */
function calledIn(compound) {
    const called = [];
    for (let i = 0; i < compound.length; i++) {
        const c = compound[i];
        if (c === "\\")
            i += 1;
        else if (c === "[")
            i = closeOf(compound, i);
        else if (c === "(") {
            const close = closeOf(compound, i);
            let start = i;
            while (start > 0 && /[\w-]/.test(compound[start - 1]))
                start -= 1;
            if (start < i && compound[start - 1] === ":")
                called.push({ name: compound.slice(start, i), inside: compound.slice(i + 1, close) });
            i = close;
        }
    }
    return called;
}
/** What `:has()` asks of the element's own children, when that is all it asks (`:has(> a)`); undefined when it may ask for less. */
function childrenIn(inside, depth) {
    const wanted = [];
    for (const relative of outside(inside, /,/)) {
        const child = /^\s*>\s*([^]*)$/.exec(relative)?.[1];
        if (child === undefined || outside(child.trim(), COMBINATOR).filter(Boolean).length !== 1)
            return undefined;
        wanted.push(...subjectsOf(child, depth));
    }
    return wanted.length ? wanted : undefined;
}
const unescaped = (name) => name.replace(/[\ue000-\uf8ff]/g, (c) => String.fromCharCode(c.charCodeAt(0) - ESCAPED_AT)).toLowerCase();
/** Where the compound selector names a pseudo-element, outside every bracket; -1 when it names none. */
function pseudoElementAt(compound) {
    for (let i = 0; i < compound.length; i++) {
        const c = compound[i];
        if (c === "\\")
            i += 1;
        else if (c === "(" || c === "[")
            i = closeOf(compound, i);
        else if (c === ":" && PSEUDO_ELEMENT.test(compound.slice(i, i + 14)))
            return i;
    }
    return -1;
}
/**
 * The compound selector that names the element a selector is for (its last one), and the
 * pseudo-element it asks for there, if any: `td.p::before` is for `td.p`, with `::before`.
 */
function subjectOf(selector) {
    const last = outside(selector.trim(), COMBINATOR).filter(Boolean).pop() ?? "";
    const at = pseudoElementAt(last);
    if (at < 0)
        return last ? { compound: last, ...standsIn(selector) } : undefined;
    return { compound: last.slice(0, at) || "*", pseudo: last.slice(at), ...standsIn(selector) };
}
/**
 * The compound selector for the parent of a selector's element (`a > b`) or for an element around it
 * (`a b`), when the selector's last step is one of those two and Malimbe can read that compound.
 * After `+` or `~` nothing is followed.
 */
function standsIn(selector) {
    const steps = outside(outside(selector.trim(), /[+~]/).pop() ?? "", />/);
    const words = outside(steps[steps.length - 1].trim(), /\s/).filter(Boolean);
    if (words.length > 1)
        return isReadable(words[words.length - 2]) ? { around: words[words.length - 2] } : {};
    const parent = steps.length > 1 ? outside(steps[steps.length - 2].trim(), /\s/).filter(Boolean).pop() : undefined;
    return parent && isReadable(parent) ? { parent } : {};
}
/** True when every part of a compound selector is one Malimbe reads; any other narrows nothing, so its rule counts everywhere. */
const isReadable = (compound) => READABLE_COMPOUND.test(bare(compound));
/** What a compound selector asks of an element: its tag, id, classes, attribute names, and what stands in the brackets that narrow. */
function matcherOf(compound, depth) {
    const subject = bare(compound);
    const tag = new RegExp(`^${NAME}`).exec(subject)?.[0];
    const id = new RegExp(`#(${NAME})`).exec(subject)?.[1];
    const called = depth < MAX_NESTING ? calledIn(compound) : [];
    // A list with nothing in it that names an element narrows nothing.
    const anyOf = called.filter(({ name }) => LISTS.test(name)).map(({ inside }) => subjectsOf(inside, depth + 1)).filter((list) => list.length > 0);
    const children = called.filter(({ name }) => /^has$/i.test(name)).map(({ inside }) => childrenIn(inside, depth + 1)).filter((list) => list !== undefined);
    return {
        ...(tag ? { tag: unescaped(tag) } : {}),
        ...(id ? { id: unescaped(id) } : {}),
        classes: [...subject.matchAll(new RegExp(`\\.(${NAME})`, "g"))].map((found) => unescaped(found[1])),
        attributes: [...subject.matchAll(/\[([\w-]+)\]/g)].map((found) => found[1].toLowerCase()),
        ...(anyOf.length ? { anyOf } : {}),
        ...(children.length ? { children } : {}),
    };
}
/** The elements a selector list is for: the last compound of each selector that names an element and no pseudo-element. */
function subjectsOf(selectors, depth = 0) {
    return outside(selectors, /,/).flatMap((selector) => {
        const subject = subjectOf(selector);
        return subject && subject.pseudo === undefined ? [placedMatcher(subject, depth)] : [];
    });
}
/** The matcher for a selector's own element, with what the selector asks of its parent or of an element around it. */
function placedMatcher(subject, depth) {
    return {
        ...matcherOf(subject.compound, depth),
        ...(subject.parent ? { parent: matcherOf(subject.parent, depth) } : {}),
        ...(subject.around ? { around: matcherOf(subject.around, depth) } : {}),
    };
}
/** Takes one rule into the sheet: what its own declarations hide, strike, paint or add, for the elements its selectors are for. */
function addRule(sheet, selectors, body) {
    const style = declarationsOf(body);
    const doubt = doubtIn(style);
    const painted = paints(style);
    const adds = addsContent(style);
    if (!doubt && !painted && !adds)
        return;
    for (const selector of outside(selectors, /,/)) {
        const subject = subjectOf(selector);
        if (!subject)
            continue;
        const matcher = placedMatcher(subject, 0);
        if (subject.pseudo !== undefined) {
            if (adds && GENERATED.test(subject.pseudo))
                sheet.added.push(matcher);
            continue;
        }
        if (doubt)
            sheet.doubts.push({ matcher, doubt });
        if (painted)
            sheet.backgrounds.push(matcher);
    }
}
/** True for `@media print` and the like: every query of the list is for print, so the rules inside never apply on a screen. */
function isPrintOnly(prelude) {
    const queries = /^@media\b([^]*)$/i.exec(prelude)?.[1];
    return queries !== undefined && queries.split(",").every((query) => /^(?:only\s+)?print(?:\s+and\b[^]*)?$/i.test(query.trim()));
}
/** The block that opens after `prelude`, inside `around`. In a nested rule `&` stands for the elements of the rule around it. */
function opened(prelude, around) {
    const inert = (around?.inert ?? false) || NOT_ELEMENT_RULES.test(prelude) || isPrintOnly(prelude);
    const rules = around?.rules ?? 0;
    if (prelude.startsWith("@"))
        return { ...(around?.selectors === undefined ? {} : { selectors: around.selectors }), inert, rules, own: [] };
    const parent = around?.selectors;
    const uses = parent === undefined ? 0 : prelude.split("&").length - 1;
    if (parent === undefined || uses === 0)
        return { selectors: prelude, inert, rules: rules + 1, own: [] };
    // Past a few levels, or where writing it out would make a very long selector, `&` stands for any element: the safe side.
    const short = rules < MAX_NESTING && prelude.length + uses * (parent.length + 5) <= MAX_SELECTOR;
    return { selectors: prelude.replaceAll("&", short ? `:is(${parent})` : ":is(*)"), inert, rules: rules + 1, own: [] };
}
function closed(sheet, block) {
    if (!block.inert && block.selectors !== undefined && block.own.length)
        addRule(sheet, block.selectors, block.own.join(";"));
}
/**
 * The rules of the file's own `<style>` blocks. A rule inside `@media` or `@supports` counts as if
 * it always applied, except a rule for print alone: the report is read as a screen shows it. A rule inside a rule (nesting) is a rule of its own, and the declarations
 * around it still belong to the outer rule. A block the sheet leaves open ends with the sheet.
 */
export function sheetOf(root) {
    const sheet = { doubts: [], backgrounds: [], added: [], painted: new Map() };
    const styles = [];
    for (const element of elementsIn(root))
        if (tagOf(element) === "style" && !isPrintOnly(`@media ${(attributeOf(element, "media") ?? "").trim()}`))
            styles.push(textIn(element));
    const css = withoutWrapperMarks(withoutComments(styles.join("\n")));
    const blocks = [];
    let from = 0;
    for (let i = 0; i < css.length; i++) {
        const c = css[i];
        if (c === "\\")
            i += 1;
        else if (c === "\"" || c === "'")
            i = stringEnd(css, i);
        else if (c === ";" || c === "{" || c === "}") {
            const piece = css.slice(from, i);
            from = i + 1;
            if (c === "{")
                blocks.push(opened(piece.trim(), blocks.at(-1)));
            else
                blocks.at(-1)?.own.push(piece);
            if (c === "}") {
                const block = blocks.pop();
                if (block)
                    closed(sheet, block);
            }
        }
    }
    blocks.at(-1)?.own.push(css.slice(from));
    for (let block = blocks.pop(); block; block = blocks.pop())
        closed(sheet, block);
    return sheet;
}
/** Each element's matcher, kept: every element in a table asks the ones around it about the same rules. */
const MATCHERS = new WeakMap();
function matcherFor(node) {
    const known = MATCHERS.get(node) ?? newMatcherFor(node);
    MATCHERS.set(node, known);
    return known;
}
/** An element as selectors see it; its classes are read when the first rule asks for them. */
function newMatcherFor(node) {
    const tag = tagOf(node);
    let classes;
    let children;
    const fits = (matcher) => (!matcher.tag || matcher.tag === tag)
        && (!matcher.id || matcher.id === (attributeOf(node, "id") ?? "").toLowerCase())
        && matcher.attributes.every((name) => hasAttribute(node, name))
        && matcher.classes.every((name) => (classes ??= (attributeOf(node, "class") ?? "").toLowerCase().split(/\s+/)).includes(name))
        && (matcher.anyOf ?? []).every((list) => list.some(fits))
        && (matcher.children ?? []).every((list) => (children ??= childElements(node).map(matcherFor)).some((child) => list.some(child)))
        && (!matcher.parent || fitsParent(node, matcher.parent))
        && (!matcher.around || fitsAround(node, matcher.around));
    return fits;
}
function fitsParent(node, matcher) {
    const parent = parentOf(node);
    return parent !== null && matcherFor(parent)(matcher);
}
/** For each matcher, whether it fits an element or one around it: the cells of a table share the answer. */
const FITS_HERE_OR_AROUND = new WeakMap();
function fitsAround(node, matcher) {
    const answers = FITS_HERE_OR_AROUND.get(matcher) ?? new WeakMap();
    FITS_HERE_OR_AROUND.set(matcher, answers);
    const asked = [];
    let answer = false;
    for (let at = parentOf(node); at && !answer; at = parentOf(at)) {
        const known = answers.get(at);
        asked.push(at);
        answer = known ?? matcherFor(at)(matcher);
        if (known !== undefined)
            break;
    }
    for (const element of asked)
        answers.set(element, answer);
    return answer;
}
/** True when the element, or one around it, is given a background by the file. */
function hasBackground(node, sheet) {
    const path = [];
    let at = node;
    while (at && !sheet.painted.has(at)) {
        path.push(at);
        at = parentOf(at);
    }
    let painted = at ? sheet.painted.get(at) === true : false;
    for (const element of path.reverse()) {
        painted ||= hasAttribute(element, "bgcolor") || hasAttribute(element, "background") || paints(declarationsOf(attributeOf(element, "style") ?? ""))
            || (sheet.backgrounds.length > 0 && sheet.backgrounds.some(matcherFor(element)));
        sheet.painted.set(element, painted);
    }
    return painted;
}
/** How one element hides or strikes the text inside it, by its own tag, attributes, inline style and the file's rules for it. */
function hidingOf(node, sheet) {
    const tag = tagOf(node);
    if (STRUCK_ELEMENTS.has(tag))
        return "struck";
    if (UNSHOWN_ATTRIBUTES.some((name) => hasAttribute(node, name)) || UNSHOWN_ELEMENTS.has(tag) || (OPENED_ELEMENTS.has(tag) && !hasAttribute(node, "open")))
        return "gone";
    if (PICTURE_ELEMENTS.has(tag))
        return "picture";
    const inline = attributeOf(node, "style");
    if (inline) {
        const style = declarationsOf(inline);
        const said = doubtIn(style);
        if (said)
            return said;
        // White text is unseen on a white page; on a background of its own (a heading row, a badge) it is not.
        if (says(style, "color", (value) => WHITE.test(value)) && !hasBackground(node, sheet))
            return "unseen";
    }
    if (!sheet.doubts.length)
        return undefined;
    const fits = matcherFor(node);
    return sheet.doubts.find((rule) => fits(rule.matcher))?.doubt;
}
/**
 * What one element does to the text inside it: how it hides or strikes it, or else that a rule of
 * the file puts generated text before or after it.
 */
export function doubtOf(node, sheet) {
    return hidingOf(node, sheet) ?? (sheet.added.length && sheet.added.some(matcherFor(node)) ? "added" : undefined);
}
/**
 * How the elements from `start` up to the document hide or strike the text inside them; the
 * outermost one that says something counts. Generated text on an element around a row is not in the
 * row, so it is not looked for here. `known` keeps each element's answer, so a file is walked once.
 */
export function doubtFrom(start, known, sheet) {
    const path = [];
    let node = start;
    while (node && !known.has(node)) {
        path.push(node);
        node = parentOf(node);
    }
    let doubt = node ? known.get(node) : undefined;
    for (const element of path.reverse()) {
        doubt ??= hidingOf(element, sheet);
        known.set(element, doubt);
    }
    return doubt;
}
