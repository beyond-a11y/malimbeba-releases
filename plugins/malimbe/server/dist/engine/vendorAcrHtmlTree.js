/**
 * A vendor report's HTML as the tree a browser builds from it, by the HTML parsing algorithm
 * (parse5): a tag left open or closed out of order ends where a browser ends it, and the elements
 * a browser adds (`html`, `head`, `body`, `tbody`) are there. Two things are added to that tree so
 * that a row a browser does not render is still found and listed: a `<template>`'s content stands
 * inside the template, and the text of `<noscript>`, `<noembed>`, `<noframes>` and `<iframe>` (which
 * a browser with scripts on keeps as text) is read as markup inside that element. Nothing here
 * calls itself: a file may nest elements as deep as it likes.
 */
import { parse, parseFragment } from "parse5";
/** Elements whose content a browser with scripts on keeps as text and does not render. */
const KEPT_AS_TEXT = new Set(["noscript", "noembed", "noframes", "iframe"]);
/**
 * Elements after which a line of text ends. This is the list the reader has always used for a
 * cell's lines (node-html-parser's), kept so that a cell reads as it did.
 */
const BLOCKS = new Set([
    "h1", "h2", "h3", "h4", "h5", "h6", "header", "hgroup", "details", "dialog", "dd", "div", "dt", "fieldset", "figcaption",
    "figure", "footer", "form", "table", "td", "th", "tr", "address", "article", "aside", "blockquote", "br", "center", "hr",
    "legend", "li", "main", "nav", "ol", "option", "p", "pre", "section", "summary", "ul",
]);
export const isElement = (node) => "tagName" in node;
const isText = (node) => node.nodeName === "#text";
/** The element's name in lower case (an SVG element's name keeps its capitals in the tree). */
export const tagOf = (node) => node.tagName.toLowerCase();
export function attributeOf(node, name) {
    for (const attribute of node.attrs)
        if (attribute.name === name)
            return attribute.value;
    return undefined;
}
export const hasAttribute = (node, name) => attributeOf(node, name) !== undefined;
/** The element around this one; null at the top of the document. */
export function parentOf(node) {
    const parent = node.parentNode;
    return parent && isElement(parent) ? parent : null;
}
export const childElements = (node) => node.childNodes.filter(isElement);
/** Puts `children` inside `parent`, after what it holds. */
function adopt(parent, children) {
    for (const child of children) {
        child.parentNode = parent;
        parent.childNodes.push(child);
    }
}
/** A node's children, last first, onto the pile of nodes still to read: the first child is then read next. */
function pile(open, parent) {
    for (let i = parent.childNodes.length - 1; i >= 0; i--)
        open.push(parent.childNodes[i]);
}
/**
 * The document's tree. Kept-as-text content is read as markup while the characters read that way
 * stay within the file's own length, so that such elements written inside one another over and
 * over are not read again each time.
 */
export function htmlTree(html) {
    const root = parse(html, { scriptingEnabled: true });
    let rereadLeft = html.length;
    const open = [];
    pile(open, root);
    for (let node = open.pop(); node; node = open.pop()) {
        if (!isElement(node))
            continue;
        if ("content" in node) {
            const template = node;
            adopt(template, template.content.childNodes);
            template.content.childNodes = [];
        }
        else if (KEPT_AS_TEXT.has(tagOf(node))) {
            const text = textIn(node);
            if (text.trim() && text.length <= rereadLeft) {
                rereadLeft -= text.length;
                node.childNodes = [];
                adopt(node, parseFragment(text, { scriptingEnabled: false }).childNodes);
            }
        }
        pile(open, node);
    }
    return root;
}
/** Every element under `root`, in the order of the file. */
export function* elementsIn(root) {
    const open = [];
    pile(open, root);
    for (let node = open.pop(); node; node = open.pop()) {
        if (!isElement(node))
            continue;
        yield node;
        pile(open, node);
    }
}
/** The text under `node` as the file has it. */
export function textIn(node) {
    const parts = [];
    const open = [];
    pile(open, node);
    for (let at = open.pop(); at; at = open.pop()) {
        if (isText(at))
            parts.push(at.value);
        else if (isElement(at))
            pile(open, at);
    }
    return parts.join("");
}
/** The text under `node` when it is short: at most `limit` characters in at most `limit` nodes. Undefined when there is more. */
export function shortTextIn(node, limit) {
    let text = "";
    let seen = 0;
    const open = [];
    pile(open, node);
    for (let at = open.pop(); at; at = open.pop()) {
        if (++seen > limit)
            return undefined;
        if (isText(at))
            text += at.value;
        else if (isElement(at))
            pile(open, at);
        if (text.length > limit)
            return undefined;
    }
    return text;
}
const endLine = (lines) => {
    if (!lines.pieces.length)
        return;
    const line = lines.pieces.join("").replace(/\s{2,}/g, " ").trim();
    lines.done.push(line);
    lines.length += line.length + 1;
    lines.pieces = [];
    lines.spaced = false;
};
function addText(lines, text) {
    if (!/\S/.test(text)) {
        if (lines.pieces.length)
            lines.spaced = true;
        return;
    }
    lines.pieces.push(lines.spaced || /^\s/.test(text) ? ` ${text.trim()}` : text.trim());
    lines.spaced = /\s$/.test(text);
}
/**
 * The lines of text under `node`: a new line where a block element starts or ends, white space
 * run together. It stops once the lines hold more than `limit` characters.
 */
export function linesOf(node, source, limit) {
    const lines = { done: [], pieces: [], spaced: false, length: 0 };
    let more = false;
    /** What is still to come: a node to read, or (null) the end of a block element. */
    const open = [];
    pile(open, node);
    // `length` counts a line break after every line, so the text is one character shorter.
    while (open.length && lines.length <= limit + 1) {
        const at = open.pop();
        if (!at)
            endLine(lines);
        else if (isText(at))
            addText(lines, at.value);
        else if (isElement(at)) {
            const instead = source.instead(at);
            const known = instead === undefined ? source.known(at) : undefined;
            if (instead !== undefined)
                addText(lines, instead);
            else if (known) {
                endLine(lines);
                for (const line of known.lines) {
                    lines.done.push(line);
                    lines.length += line.length + 1;
                }
                more ||= known.more;
            }
            else {
                if (BLOCKS.has(tagOf(at))) {
                    endLine(lines);
                    open.push(null);
                }
                pile(open, at);
            }
        }
    }
    endLine(lines);
    return { lines: lines.done, more: more || lines.length > limit + 1 };
}
