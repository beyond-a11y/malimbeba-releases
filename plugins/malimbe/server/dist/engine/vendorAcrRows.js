/**
 * A vendor report's tables as rows of cells, from HTML and from DOCX. Each table is kept apart from
 * the next, a cell merged across columns or down rows is in every place it covers, and a cell whose
 * text may not be what the page shows says so in `unsure`: text that is struck, hidden, deleted or a
 * placeholder, in the cell or through its row, its table or anything around them. A hidden row is
 * kept and marked, not left out: the file still states its level, and only a script or a reader's
 * click decides whether it is shown. What a cell means is decided in vendorAcr.ts.
 */
import he from "he"; // CommonJS: default import only
import { FOOTNOTE_MARK } from "./pdfTables.js";
import { isUtf8 } from "node:buffer";
import { decodedText, docxDocument, isOn, isUtf16, toggled, valueOf, wordNames, XML_TOKEN, zipEntry } from "./vendorAcrDocxParts.js";
import { doubtFrom, doubtOf, sheetOf } from "./vendorAcrHtmlHidden.js";
import { attributeOf, htmlTree, isElement, linesOf, parentOf, shortTextIn, tagOf } from "./vendorAcrHtmlTree.js";
export { zipEntry };
export const STRUCK = "it has struck-through text, so what it says now is not certain.";
export const HIDDEN = "it has hidden text, so what it shows is not certain.";
export const NOT_SHOWN = "it is in a part of the file that is hidden, so it may not be part of what the report shows.";
export const PICTURE = "it has a picture or a form field in it, so its text is not all that it shows.";
export const ADDED = "a style rule of the file adds text to it that is not in the file's text, so what it shows is not certain.";
export const SHIFTED = "a cell of its table is hidden or deleted, so which column each cell stands in is not certain.";
export const DELETED = "it is marked as deleted by a tracked change, so it may not be part of the report.";
export const TOO_LONG = "one of its cells holds more text than a report's cell does.";
export const oneLine = (text) => text.replace(/\s+/g, " ").trim();
/** How far into a file a browser looks for a `<meta>` that names the page's encoding. */
const ENCODING_PRESCAN = 1024;
const UTF8_MARK = Buffer.from([0xef, 0xbb, 0xbf]);
/** What a browser takes for a page that names no encoding and is not UTF-8 (Word's "Save as Web Page" writes it). */
const FALLBACK_ENCODING = "windows-1252";
/** The encoding a `<meta>` at the start of the file names, as the decoder knows it; undefined when none does. */
function namedEncoding(file) {
    for (const [tag] of file.toString("latin1", 0, ENCODING_PRESCAN).replace(/<!--[^]*?(?:-->|$)/g, "").matchAll(/<meta\b[^>]*>/gi)) {
        // `content="... charset=x"` counts only with http-equiv="Content-Type"; elsewhere only a charset attribute of the tag's own.
        const own = /\bhttp-equiv\s*=\s*["']?content-type\b/i.test(tag) ? tag : tag.replace(/(?<!charset\s*=\s*)(["'])[^"']*\1/gi, '""');
        const label = /\bcharset\s*=\s*["']?\s*([\w:.-]+)/i.exec(own)?.[1];
        if (!label)
            continue;
        try {
            return new TextDecoder(label).encoding;
        }
        catch {
            continue; // a name the decoder does not know says nothing
        }
    }
    return undefined;
}
/** Windows-1252's characters for bytes 80 to 9F, where it differs from Latin-1 (curly quotes, dashes, the euro sign). */
const WINDOWS_1252_HIGH = "\u20ac\u0081\u201a\u0192\u201e\u2026\u2020\u2021\u02c6\u2030\u0160\u2039\u0152\u008d\u017d\u008f" +
    "\u0090\u2018\u2019\u201c\u201d\u2022\u2013\u2014\u02dc\u2122\u0161\u203a\u0153\u009d\u017e\u0178";
/** Decoded here: Node 20's own decoder reads Windows-1252 as Latin-1, which turns its curly quotes into control characters. */
const windows1252 = (file) => file.toString("latin1").replace(/[\u0080-\u009f]/g, (byte) => WINDOWS_1252_HIGH[byte.charCodeAt(0) - 0x80]);
/** `file` in a single-byte `encoding`; Windows-1252 when this Node build does not carry that encoding. */
function singleByteText(file, encoding) {
    if (encoding === FALLBACK_ENCODING)
        return windows1252(file);
    try {
        return new TextDecoder(encoding).decode(file);
    }
    catch {
        return windows1252(file);
    }
}
/**
 * An HTML file's text, decoded as a browser decodes it: UTF-16 or UTF-8 when its byte order mark
 * (or, for UTF-16, its NUL bytes) says so; else the encoding a `<meta>` in its first 1,024 bytes
 * names; else UTF-8 when the bytes are UTF-8, and Windows-1252 when they are not.
 */
export function htmlText(file) {
    if (isUtf16(file) || file.subarray(0, 3).equals(UTF8_MARK))
        return decodedText(file);
    const named = namedEncoding(file);
    // A <meta> cannot be read at all in a UTF-16 file, so one that names UTF-16 is wrong: a browser takes UTF-8 for it.
    if (named && named !== "utf-8" && !named.startsWith("utf-16"))
        return singleByteText(file, named);
    return named || isUtf8(file) ? decodedText(file) : singleByteText(file, FALLBACK_ENCODING);
}
const MAX_SPAN = 63;
const MAX_ROW_SPAN = 2000;
/** A criterion, level or remarks cell is far shorter; a cell that wraps a whole document is not one. */
const MAX_CELL_TEXT = 20_000;
const CELLS = new Set(["td", "th"]);
const COLUMNS = new Set(["col", "colgroup"]);
const spanOf = (value) => Math.min(Math.max(Number.parseInt(value ?? "", 10) || 1, 1), MAX_SPAN);
/** A footnote mark is a few characters in an element or two; anything longer is not looked through. */
const MAX_MARK = 40;
const isRaised = (node) => {
    const tag = tagOf(node);
    return tag === "sup" || /vertical-align\s*:\s*super/i.test(attributeOf(node, "style") ?? "") || (tag === "a" && /^#/.test(attributeOf(node, "href") ?? ""));
};
/** A raised mark after a number would read as one more of its digits ("1.4.1" and a raised 1): it is set apart by spaces. */
function markOf(node) {
    if (!isRaised(node))
        return undefined;
    const mark = shortTextIn(node, MAX_MARK)?.trim();
    return mark !== undefined && FOOTNOTE_MARK.test(mark) ? ` ${mark} ` : undefined;
}
/** The reason a cell gives for what the cell itself, or an element inside it, does to its text. */
const IN_CELL = { struck: STRUCK, gone: HIDDEN, unseen: HIDDEN, picture: PICTURE, added: ADDED };
/** The reason a cell gives for what its row, its table or an element around them does to it. */
const aroundCell = (doubt) => (doubt === undefined ? undefined : doubt === "struck" ? STRUCK : NOT_SHOWN);
/** A cell's text, and `around` or the first thing inside the cell that leaves the text in doubt. */
function htmlCell(cell, at, facts, around) {
    const within = facts.inside.get(cell);
    let unsure = around ?? (within && IN_CELL[within]);
    const { lines, more } = facts.texts.get(cell) ?? { lines: [], more: false };
    const text = lines.join("\n");
    if (more || text.length > MAX_CELL_TEXT)
        unsure ??= TOO_LONG;
    return { text: text.slice(0, MAX_CELL_TEXT), at, span: spanOf(attributeOf(cell, "colspan")), ...(unsure ? { unsure } : {}) };
}
/** One row's cells, with those that reach down from the rows above; `below` are the cells that reach on. */
function htmlRow(tr, reached, cellOf) {
    const fromAbove = [...reached].sort((a, b) => a.cell.at - b.cell.at);
    const below = [];
    const cells = [];
    let at = 0;
    const takeFromAbove = (all) => {
        while (fromAbove.length && (all || fromAbove[0].cell.at <= at)) {
            const above = fromAbove.shift();
            cells.push(above.cell);
            at = Math.max(at, above.cell.at + above.cell.span);
            if (above.rows > 1)
                below.push({ cell: above.cell, rows: above.rows - 1 });
        }
    };
    for (const node of tr.childNodes) {
        if (!isElement(node) || !CELLS.has(tagOf(node)))
            continue;
        takeFromAbove(false);
        const rows = Math.min(Math.max(Number.parseInt(attributeOf(node, "rowspan") ?? "", 10) || 1, 1), MAX_ROW_SPAN);
        const cell = cellOf(node, at);
        cells.push(cell);
        at += cell.span;
        if (rows > 1)
            below.push({ cell, rows: rows - 1 });
    }
    takeFromAbove(true);
    return { cells, below };
}
/** One walk through the tree for everything the rows are made from. */
function partsOf(root, sheet) {
    const parts = { rows: [], cells: [], inCells: [], shifted: new Set() };
    const open = [];
    const pile = (children, table, inCell) => {
        for (let i = children.length - 1; i >= 0; i--) {
            const node = children[i];
            if (isElement(node))
                open.push({ node, table, inCell });
        }
    };
    pile(root.childNodes, null, false);
    for (let at = open.pop(); at; at = open.pop()) {
        const { node, table, inCell } = at;
        const tag = tagOf(node);
        const isCell = CELLS.has(tag);
        if (inCell)
            parts.inCells.push(node);
        if (isCell)
            parts.cells.push(node);
        else if (tag === "tr")
            parts.rows.push({ tr: node, table });
        else if (COLUMNS.has(tag) && ["gone", "unseen"].includes(doubtOf(node, sheet) ?? ""))
            parts.shifted.add(table);
        pile(node.childNodes, tag === "table" ? node : table, inCell || isCell);
    }
    return parts;
}
/**
 * Each cell's text and the first thing inside it that leaves the text in doubt. Both are worked
 * out from the end of the file to its start, so that a cell inside a cell is known before the cell
 * around it and is not read again for it.
 */
function cellFacts(parts, sheet) {
    const facts = { texts: new Map(), inside: new Map() };
    for (let i = parts.inCells.length - 1; i >= 0; i--) {
        const node = parts.inCells[i];
        const doubt = doubtOf(node, sheet) ?? facts.inside.get(node);
        const parent = parentOf(node);
        if (doubt && parent)
            facts.inside.set(parent, doubt);
    }
    const source = { instead: markOf, known: (node) => facts.texts.get(node) };
    for (let i = parts.cells.length - 1; i >= 0; i--)
        facts.texts.set(parts.cells[i], linesOf(parts.cells[i], source, MAX_CELL_TEXT));
    return facts;
}
/**
 * Each table's rows, with a table inside a cell as a table of its own (its text is in that cell
 * too). The tree is the one a browser builds (see vendorAcrHtmlTree.ts). A cell that spans rows is
 * in every row it covers, and stops at the end of its row group (thead, tbody, tfoot) as it does in
 * a browser. A row that is hidden or struck through its own element or any element around it has
 * every cell unsure, and so has a row or a cell that a style rule adds generated text to; a table
 * with a cell that a browser leaves out of the layout has every cell unsure, since the cells beside
 * it move one column over.
 */
function tablesIn(root) {
    const sheet = sheetOf(root);
    const parts = partsOf(root, sheet);
    const facts = cellFacts(parts, sheet);
    const around = new Map();
    const tables = new Map();
    const shifted = new Set();
    const reaching = new Map();
    for (const { tr, table: element } of asShown(parts.rows)) {
        let table = tables.get(element);
        if (!table) {
            table = [];
            tables.set(element, table);
            if (parts.shifted.has(element))
                shifted.add(table);
        }
        const rows = table;
        const aroundRow = aroundCell(doubtFrom(tr, around, sheet)) ?? (doubtOf(tr, sheet) === "added" ? ADDED : undefined);
        const group = parentOf(tr);
        const { cells, below } = htmlRow(tr, reaching.get(group) ?? [], (node, at) => {
            const own = doubtOf(node, sheet);
            if (own === "gone")
                shifted.add(rows);
            return htmlCell(node, at, facts, aroundRow ?? (own && IN_CELL[own]));
        });
        reaching.set(group, below);
        table.push(cells);
    }
    return [...tables.values()].map((table) => (shifted.has(table) ? table.map((row) => row.map((cell) => ({ unsure: SHIFTED, ...cell }))) : table));
}
/**
 * The rows in the order a browser shows them: a table's first `<thead>` above its other rows and its
 * first `<tfoot>` under them, wherever the file has them. Each table's rows stay together, in the
 * order the tables start in the file.
 */
function asShown(rows) {
    const first = new Map();
    const placed = rows.map((row, at) => {
        const group = parentOf(row.tr);
        const tag = group ? tagOf(group) : "";
        const table = first.get(row.table) ?? { at };
        first.set(row.table, table);
        if (tag === "thead" && group)
            table.thead ??= group;
        if (tag === "tfoot" && group)
            table.tfoot ??= group;
        return { row, at, group, table };
    });
    const rank = (one) => (one.group && one.group === one.table.thead ? 0 : one.group && one.group === one.table.tfoot ? 2 : 1);
    return placed.sort((a, b) => a.table.at - b.table.at || rank(a) - rank(b) || a.at - b.at).map(({ row }) => row);
}
/** Elements whose text is not the page's own running text, or is read as a table. */
const NOT_RUNNING_TEXT = new Set(["table", "head", "script", "style", "template", "select", "textarea"]);
/** The page's text outside its tables is read this far: more than any report holds. */
const MAX_TEXT_OUTSIDE = 2_000_000;
const NO_TEXT = { lines: [], more: false };
/** The lines of the page's text that stand outside every table. */
function linesOutsideTables(root) {
    const source = { instead: markOf, known: (node) => (NOT_RUNNING_TEXT.has(tagOf(node)) ? NO_TEXT : undefined) };
    return [...linesOf(root, source, MAX_TEXT_OUTSIDE).lines];
}
/** A report's tables, and the lines of its text outside them. A file's bytes are decoded by `htmlText`. */
export function htmlRead(html) {
    const root = htmlTree(typeof html === "string" ? html : htmlText(html));
    return { tables: tablesIn(root), outside: linesOutsideTables(root) };
}
const PLAIN_RUN = { raised: false, own: {}, style: {} };
/** Elements whose text is not the document's own: deleted, moved away, or a second copy for older programs. */
const NOT_SHOWN_ELEMENTS = new Set(["w:del", "w:moveFrom", "mc:Fallback"]);
/** What a run writes between two words without a `w:t`. */
const BREAKS = new Map([["w:br", "\n"], ["w:cr", "\n"], ["w:tab", " "], ["w:ptab", " "], ["w:noBreakHyphen", "-"]]);
/**
 * What a cell shows without a `w:t`, kept in the cell's words so that a level cell that carries one
 * is not a level on its own. A footnote's or endnote's mark: the note may say more than the cell
 * does ("except in the mobile app"). A symbol: a cross or an empty box before "Supports". A legacy
 * drop-down list or checkbox: Word shows the entry chosen or the box, and no run holds it.
 */
const MARKS = new Map([
    ["w:footnoteReference", " [footnote] "], ["w:endnoteReference", " [endnote] "], ["w:sym", " [symbol] "],
    ["w:ddList", " [drop-down list] "], ["w:checkBox", " [checkbox] "],
]);
const EITHER_FORM = "it has text that Word shows in one of two forms, and Malimbe cannot tell which, so what it says is not certain.";
const NO_FORMS = { choice: "", fallback: "" };
/** `w:rPrChange`, `w:tcPrChange`, `w:trPrChange` and the like hold the properties as they were before a tracked change. */
const isFormerProperties = (tag) => tag.startsWith("w:") && tag.endsWith("Change");
const newTable = () => ({ rows: [], above: new Map(), merging: new Set(), look: {}, shifted: false });
function tableNow(reading) {
    if (!reading.tables.length)
        reading.tables.push(newTable());
    return reading.tables[reading.tables.length - 1];
}
function addText(reading, text) {
    const cell = reading.cells.at(-1);
    if (!cell)
        return;
    if (cell.text.length + text.length > MAX_CELL_TEXT)
        cell.unsure ??= TOO_LONG;
    else
        cell.text += text;
}
function closeCell(reading) {
    const cell = reading.cells.pop();
    const row = reading.rows.at(-1);
    if (!cell || !row)
        return;
    // A cell carries on a merge only when the cell above it started one or carries one on; otherwise Word shows it as its own cell.
    const { merging } = row.table;
    const above = cell.continues && merging.has(row.next) ? row.table.above.get(row.next) : undefined;
    if (cell.restarts || above)
        merging.add(row.next);
    else
        merging.delete(row.next);
    const own = cell.text.split("\n").map(oneLine).filter(Boolean).join("\n");
    const closed = above
        ? { ...above, at: row.next, span: cell.span }
        : { text: own, at: row.next, span: cell.span, ...(cell.unsure ? { unsure: cell.unsure } : {}) };
    row.cells.push(closed);
    row.table.above.set(row.next, closed);
    row.next += cell.span;
}
function closeRow(reading) {
    const row = reading.rows.pop();
    if (!row)
        return;
    // Marked on the cells themselves: a cell merged down from this row is a copy made after this, and carries the doubt.
    if (row.unsure)
        for (const cell of row.cells)
            cell.unsure ??= row.unsure;
    row.table.rows.push(row.cells);
}
function closeTable(reading) {
    const table = reading.tables.pop();
    if (!table)
        return;
    // Rows and cells a damaged file left open inside this table go with it.
    while (reading.cells.length && reading.cells[reading.cells.length - 1].table === table)
        reading.cells.pop();
    while (reading.rows.length && reading.rows[reading.rows.length - 1].table === table)
        reading.rows.pop();
    if (table.shifted)
        for (const row of table.rows)
            for (const cell of row)
                cell.unsure ??= SHIFTED;
    reading.done.push(table.rows);
    addText(reading, `\n${table.rows.map((row) => row.map((cell) => cell.text).join("\n")).join("\n")}\n`);
}
/** Text of a `w:t`. Its run's own formatting decides whether it is struck or hidden; where the run says nothing, any style that applies to it does. */
function readText(reading, text) {
    const cell = reading.cells.at(-1);
    if (!reading.inText || !cell)
        return;
    if (reading.alternate > 0)
        reading.forms = reading.fallbacks > 0 ? { ...reading.forms, fallback: reading.forms.fallback + text } : { ...reading.forms, choice: reading.forms.choice + text };
    if (reading.notShown > 0)
        return;
    const { run } = reading;
    const styled = [run.style, reading.paragraph, cell.table.look, reading.styles.always];
    if (run.own.struck ?? styled.some((look) => look.struck))
        cell.unsure ??= STRUCK;
    if (run.own.hidden ?? styled.some((look) => look.hidden))
        cell.unsure ??= HIDDEN;
    const said = he.decode(text);
    addText(reading, run.raised && FOOTNOTE_MARK.test(said.trim()) ? ` ${said.trim()} ` : said);
}
/** A property of a run, or the style of a paragraph or a table. True when the tag was one of them. */
function readFormatting(reading, tag, whole) {
    const { run, styles } = reading;
    if (tag === "w:vertAlign")
        reading.run = { ...run, raised: valueOf(whole) === "superscript" };
    else if (tag === "w:position")
        reading.run = { ...run, raised: run.raised || Number.parseInt(valueOf(whole) ?? "", 10) > 0 };
    else if (tag === "w:rStyle")
        reading.run = { ...run, style: styles.of(valueOf(whole)), raised: run.raised || /(?:foot|end)note/i.test(valueOf(whole) ?? "") };
    else if (tag === "w:strike" || tag === "w:dstrike" || tag === "w:vanish")
        reading.run = { ...run, own: toggled(run.own, tag, whole) };
    else if (tag === "w:pStyle")
        reading.paragraph = styles.of(valueOf(whole));
    else if (tag === "w:tblStyle") {
        const table = reading.tables.at(-1);
        if (table)
            table.look = styles.of(valueOf(whole));
    }
    else
        return false;
    return true;
}
/** A property of a cell or of a row. True when the tag was one of them. */
function readCellOrRowProperty(reading, tag, whole) {
    const cell = reading.cells.at(-1);
    const row = reading.rows.at(-1);
    if (tag === "w:gridSpan") {
        if (cell)
            cell.span = spanOf(valueOf(whole));
    }
    else if (tag === "w:vMerge") {
        const merge = valueOf(whole) ?? "continue";
        if (cell)
            Object.assign(cell, { continues: merge === "continue", restarts: merge === "restart" });
    }
    else if (tag === "w:cellDel") {
        // A cell deleted by a tracked change: once the change is accepted the cells after it stand one column over.
        if (cell) {
            cell.unsure ??= DELETED;
            cell.table.shifted = true;
        }
    }
    else if (tag === "w:gridBefore") {
        // Columns the row leaves empty before its first cell.
        if (row && !row.cells.length)
            row.next = spanOf(valueOf(whole));
    }
    else if (tag === "w:hidden" && reading.inRowProperties) {
        if (row && isOn(whole))
            row.unsure ??= NOT_SHOWN;
    }
    else
        return false;
    return true;
}
function openElement(reading, tag, whole, selfClosing) {
    const between = BREAKS.get(tag);
    const mark = MARKS.get(tag);
    if (between !== undefined)
        addText(reading, between);
    else if (mark !== undefined) {
        if (reading.notShown === 0)
            addText(reading, mark);
    }
    else if (tag === "w:altChunk")
        reading.broughtIn += 1;
    else if (tag === "w:r")
        reading.run = PLAIN_RUN;
    else if (tag === "w:p")
        reading.paragraph = {};
    else if (tag === "w:t")
        reading.inText = !selfClosing;
    else if (NOT_SHOWN_ELEMENTS.has(tag)) {
        // In a row's properties `w:del` marks the whole row as deleted; its text may be left as it was.
        const row = reading.rows.at(-1);
        if (tag === "w:del" && reading.inRowProperties && row)
            row.unsure ??= DELETED;
        if (!selfClosing)
            reading.notShown += 1;
        if (!selfClosing && tag === "mc:Fallback")
            reading.fallbacks += 1;
    }
    else if (tag === "w:showingPlcHdr") {
        // The field shows its prompt ("Choose an item."), or a level nobody chose: not the document's words.
        if (reading.fields > 0 && reading.placeholderDepth < 0 && isOn(whole)) {
            reading.placeholderDepth = reading.fields;
            reading.notShown += 1;
        }
    }
    else if (selfClosing)
        return;
    else if (tag === "w:sdt")
        reading.fields += 1;
    else if (tag === "mc:AlternateContent")
        reading.alternate += 1;
    else if (tag === "w:trPr")
        reading.inRowProperties = true;
    else if (tag === "w:tbl")
        reading.tables.push(newTable());
    else if (tag === "w:tr")
        reading.rows.push({ cells: [], next: 0, table: tableNow(reading) });
    else if (tag === "w:tc")
        reading.cells.push({ text: "", span: 1, continues: false, restarts: false, table: tableNow(reading) });
}
/** Word shows the first form it understands, or the fallback. When the two say the same, it does not matter which. */
function closeAlternate(reading) {
    reading.alternate = Math.max(0, reading.alternate - 1);
    if (reading.alternate > 0)
        return;
    const cell = reading.cells.at(-1);
    if (cell && oneLine(reading.forms.choice) !== oneLine(reading.forms.fallback))
        cell.unsure ??= EITHER_FORM;
    reading.forms = NO_FORMS;
}
function closeElement(reading, tag) {
    if (tag === "w:t")
        reading.inText = false;
    else if (tag === "w:r")
        reading.run = PLAIN_RUN;
    else if (tag === "w:p")
        addText(reading, "\n");
    else if (NOT_SHOWN_ELEMENTS.has(tag)) {
        reading.notShown = Math.max(0, reading.notShown - 1);
        if (tag === "mc:Fallback")
            reading.fallbacks = Math.max(0, reading.fallbacks - 1);
    }
    else if (tag === "w:sdt") {
        reading.fields -= 1;
        if (reading.placeholderDepth > reading.fields) {
            reading.placeholderDepth = -1;
            reading.notShown = Math.max(0, reading.notShown - 1);
        }
    }
    else if (tag === "mc:AlternateContent")
        closeAlternate(reading);
    else if (tag === "w:trPr")
        reading.inRowProperties = false;
    else if (tag === "w:tbl")
        closeTable(reading);
    else if (tag === "w:tr")
        closeRow(reading);
    else if (tag === "w:tc")
        closeCell(reading);
}
function readTag(reading, tag, whole, closing, selfClosing) {
    if (isFormerProperties(tag)) {
        if (!selfClosing)
            reading.formerly = Math.max(0, reading.formerly + (closing ? -1 : 1));
    }
    else if (reading.formerly > 0 || !tag)
        return;
    else if (closing)
        closeElement(reading, tag);
    else if (!readFormatting(reading, tag, whole) && !readCellOrRowProperty(reading, tag, whole))
        openElement(reading, tag, whole, selfClosing);
}
/**
 * Each table of the document. A cell merged down (`w:vMerge`) has its text in every row it covers;
 * a table inside a cell is a table of its own, with its text in that cell too. Text that was
 * deleted or moved away (whatever element holds it), that stands in a fallback copy, or that is the
 * prompt of an unfilled field is left out. A footnote's or endnote's mark, a symbol and a legacy
 * drop-down list or checkbox are kept as "[footnote]" and the like. A cell merged down is carried on
 * only under a cell that starts the merge. Two forms of `mc:AlternateContent` that say different
 * things make their cell unsure.
 * Text that is struck or hidden, by its run's current
 * properties or by a named style, makes its cell unsure; so does a row that is hidden or marked as
 * deleted, for each of its cells, and a deleted cell, for its whole table. Properties inside a
 * tracked change of formatting are the old ones and are not read. `notes` says what the part
 * leaves out: files the document brings in from other parts.
 */
export function docxRead(docx) {
    const { xml, styles } = docxDocument(docx);
    const name = wordNames(xml);
    const reading = {
        styles, done: [], tables: [], rows: [], cells: [], inText: false, run: PLAIN_RUN, paragraph: {},
        notShown: 0, placeholderDepth: -1, fields: 0, formerly: 0, inRowProperties: false, alternate: 0, fallbacks: 0, forms: NO_FORMS, broughtIn: 0,
    };
    for (const [whole, closing, tag, selfClosing, text] of xml.matchAll(XML_TOKEN)) {
        if (text !== undefined)
            readText(reading, text);
        else
            readTag(reading, name(tag), whole, closing === "/", selfClosing === "/");
    }
    while (reading.tables.length)
        closeTable(reading);
    const one = reading.broughtIn === 1;
    const notes = reading.broughtIn
        ? [`The document brings in ${reading.broughtIn} other file${one ? "" : "s"} that Word shows in ${one ? "its" : "their"} place. Malimbe does not read ${one ? "it" : "them"}, so any rows in ${one ? "it" : "them"} are missing.`]
        : [];
    return { tables: reading.done.filter((table) => table.length > 0), notes };
}
