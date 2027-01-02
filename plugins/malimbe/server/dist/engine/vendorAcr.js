/**
 * Reads a vendor's VPAT/ACR tables. A level is taken for a row only when each of these is certain:
 * which criterion or clause the row is about, which column of its own table holds the level (the
 * one under that table's "Conformance Level" heading), that the level cell is one level and nothing
 * more, and that the cell belongs to that row alone. Any other row that states a level is listed as
 * not read, with the reason; no level is ever guessed.
 *
 * A PDF's cells are found from the borders drawn around them (pdfTables.ts). Rows of a PDF table
 * drawn without borders are listed as not read: nothing on the page says which level is whose.
 */
import { readFile, stat } from "node:fs/promises";
import { Worker } from "node:worker_threads";
import { MAX_PDF_PAGES, readPdfLayout } from "./pdfLayout.js";
import { MAX_RULES_PER_PAGE, readPdfTables } from "./pdfTables.js";
import { docxRead, htmlRead, oneLine } from "./vendorAcrRows.js";
import { CRITERIA_HEADING, ROW_END, collect, fromPdfText, fromTables, fromTextOutsideTables, headingOf, levelCellsIn } from "./vendorAcrRules.js";
import { GROUPED, LEVEL_WORDS, SHORT_RANGE, isReference, keyOf, rowSubject, titleAfter, titleWordsShared } from "./vendorAcrSubject.js";
export { keyOf, normalizeVendorLevel, otherEditionNamed, titleNearest, titleOf } from "./vendorAcrSubject.js";
export const MAX_VPAT_BYTES = 20 * 1024 * 1024;
/** An HTML report is text: one this large is not a VPAT, and its tree takes many times its size in memory. */
export const MAX_VPAT_HTML_BYTES = 5 * 1024 * 1024;
/** Far above any report: the eight published reports this was tried on each read in under six seconds. */
export const VPAT_READ_LIMIT_MS = 60_000;
const VPAT_READ_HEAP_MB = 1024;
/** The heap limit does not cover a PDF's decoded streams, so the whole process is watched as well. */
export const VPAT_READ_GROWTH_MB = 1024;
const MEMORY_CHECK_MS = 100;
const isHeaderRow = (cells) => headingOf(cells) !== undefined || CRITERIA_HEADING.test(oneLine(cells[0]?.text ?? ""));
// A numbered row of any standard ("302.1 Without Vision"). A title starts with a capital; "2.1 only)" is the end of a wrapped one.
const NUMBERED_TITLE = /^\d{1,3}(?:\.\d{1,2})*\s+[A-Z]/;
/**
 * A first cell opens a row of its own with a number and then its title, a number alone in its
 * column, a list or range of numbers, or a chapter heading. Text with no number, and a reference to
 * another standard ("9.1.1.1 (Web)"), carry on the row above. A number followed by anything else
 * ("1.4.3 for details") could be either.
 */
function opening(cell) {
    const [first = "", second = ""] = cell.split("\n").map(oneLine).filter(Boolean);
    if (ROW_END.test(first))
        return "row";
    const subject = rowSubject(first);
    if (!subject)
        return NUMBERED_TITLE.test(first) ? "row" : "rest";
    if (isReference(first))
        return "rest";
    if (!subject.rest.trim())
        return second.startsWith("(") ? "rest" : "row";
    if (GROUPED.test(subject.rest) || SHORT_RANGE.test(subject.rest))
        return "row";
    const title = titleAfter(subject.rest);
    return title !== undefined && (/^[A-Z]/.test(title) || titleWordsShared(title, keyOf(subject)) > 0) ? "row" : "unclear";
}
const sameColumns = (a, b) => a.columns.length === b.columns.length && a.columns.every((x, i) => Math.abs(x - b.columns[i]) <= 3);
const SPILLS = "text in it runs across a column line, so its cells cannot be told apart.";
const TURNED = "text that is turned or too small to place starts in one of its cells, so what the cell says is not certain.";
const STRUCK = "text in it is struck through, so what the cell says now is not certain.";
const HIDDEN = "text in it cannot be seen on the page, so what the cell shows is not certain.";
const DOUBTS = { spills: SPILLS, turned: TURNED, struck: STRUCK, hidden: HIDDEN };
const toCell = (cell) => ({ text: cell.text, at: cell.at, span: cell.span, ...(cell.unsure ? { unsure: DOUBTS[cell.unsure] } : {}) });
const NEXT_PAGE = "the next page begins with a row that has no criterion and title of its own. It may be the rest of this row, so no level was taken.";
const OPEN_FOOT = "the page ends before the row does, and Malimbe could not find the rest of it on the next page, so no level was taken.";
const REST_OR_ROW = "it starts a page, and Malimbe cannot tell whether it is a row of its own or the rest of the row before it, so no level was taken.";
/** A repeated header row sits this far down a page's table at most: a band with the table's title may come first. */
const HEADER_WITHIN_ROWS = 3;
/** The rest of a cut row is looked for on the next page, or the one after when a page without tables comes between. */
const PAGES_BACK = 2;
/** The row with a doubt put on its cells: on the first one when the row's own number is in doubt, on the others when only what it says is. */
const doubted = (row, why, number) => row.map((cell, i) => ((i === 0) === number ? { ...cell, unsure: cell.unsure ?? why } : cell));
/**
 * True for a table that shows what it is: a heading row of a criteria table, or a numbered row with
 * a level or with its criterion's own title. A number alone may be a version in a page's footer.
 */
const showsCriteria = (rows) => rows.some((cells) => {
    const [first = "", second = ""] = cells.map((cell) => cell.text);
    if (isHeaderRow(cells))
        return true;
    if (opening(first) !== "row")
        return false;
    const subject = rowSubject(first);
    return cells.some((cell) => LEVEL_WORDS.test(oneLine(cell.text))) || (subject !== undefined && titleWordsShared(oneLine(`${subject.rest} ${second}`), keyOf(subject)) > 0);
});
/**
 * The table a page's first rows may carry on: the last one with criteria on the page before, or two
 * back across a page with none. Any table after it (a page footer drawn as one, whatever its
 * columns) ends it, so nothing past that table is read under its heading; its last row may still go on there.
 */
function tableBefore(byPage, table) {
    for (let page = table.page - 1; page >= table.page - PAGES_BACK && page >= 1; page--) {
        const placed = byPage.get(page) ?? [];
        const withCriteria = placed.filter((one) => one.criteria);
        const last = withCriteria.at(-1);
        if (!last)
            continue;
        const same = withCriteria.filter((one) => sameColumns(one.table, table)).at(-1);
        if (same)
            return { placed: same, joins: same === placed.at(-1) && page === table.page - 1 };
        return last.table.columns.length === table.columns.length ? { placed: last, joins: false } : undefined;
    }
    return undefined;
}
/** `last` with the cells of `rest`, the part of the row that the page break cut off, added to its own. */
const rejoined = (last, rest) => last.map((cell) => {
    const more = rest.find((next) => next.at === cell.at && next.span === cell.span);
    if (!more || (!more.text && !more.unsure))
        return cell;
    const unsure = cell.unsure ?? more.unsure;
    return { ...cell, text: [cell.text, more.text].filter(Boolean).join("\n"), ...(unsure ? { unsure } : {}) };
});
/**
 * The PDF's tables. The first table on a page with the columns of a table on the page before
 * carries that table on, with a row that the page break cut in two put back together. Where the
 * first row of a page may be the rest of a row and cannot be put back (the columns moved, a page
 * came between, the row could be either, or it has something in the level column), the row before
 * it is not read. Neither is a row with no line under it at the end of a page, unless the same
 * table goes on from the top of the next one: what the page shows of it may not be all of it.
 * A table with no criteria in it may be the rest of a row, or the page's header or footer. Nothing
 * says which, so it is never joined: it adds nothing to the row before it, and puts it in doubt.
 */
function pdfTablesJoined(tables) {
    const joined = [];
    const byPage = new Map();
    const carriedOn = new Set();
    const open = [];
    for (const table of tables) {
        const own = table.rows.map((row) => row.map(toCell));
        const firstOnPage = !byPage.has(table.page);
        const criteria = showsCriteria(own);
        const firstOfItsColumns = !byPage.get(table.page)?.some((placed) => placed.criteria && sameColumns(placed.table, table));
        const found = firstOfItsColumns ? tableBefore(byPage, table) : undefined;
        const firstCriteria = !byPage.get(table.page)?.some((placed) => placed.criteria);
        const before = found?.joins && carriedOn.has(table.page) ? undefined : found && { ...found, joins: found.joins && criteria };
        // The header may be repeated at the top of the page, under a band; what follows it is the row to look at.
        const headerAt = own.findIndex(isHeaderRow);
        const at = headerAt >= 0 && headerAt < HEADER_WITHIN_ROWS ? headerAt + 1 : 0;
        const last = before?.placed.rows.at(-1);
        const opens = at < own.length ? opening(own[at][0]?.text ?? "") : "row";
        // The level stands on the page where its row begins. A first row that is no row of its own and
        // has something in the level column may be a row of its own after all, so neither is read.
        const addsLevel = before !== undefined && at < own.length && levelCellsIn(before.placed.rows, own[at]).some((cell) => oneLine(cell.text) || cell.unsure);
        const starts = opens === "rest" && addsLevel ? "unclear" : opens;
        let rows = own;
        if (before?.joins) {
            carriedOn.add(table.page);
            rows = before.placed.rows;
            // Column lines above this table are of something else at the top of the page: the rest of that row, for one.
            // A header with no row under it shows that the table goes on, not with what. Nor does one on a later page:
            // what the very next page does not show stays in doubt.
            if (firstOnPage && !table.linesAbove && at < own.length) {
                open.splice(0, open.length, ...open.filter((foot) => foot.rows !== rows || foot.page !== table.page - 1));
            }
            if (last && starts === "rest")
                rows[rows.length - 1] = rejoined(last, own.splice(at, 1)[0]);
            if (last && starts === "unclear") {
                rows[rows.length - 1] = doubted(last, NEXT_PAGE, false);
                own[at] = doubted(own[at], REST_OR_ROW, true);
            }
            rows.push(...own);
        }
        else {
            if (before && last && (firstCriteria || sameColumns(before.placed.table, table)) && (starts !== "row" || !criteria)) {
                before.placed.rows[before.placed.rows.length - 1] = doubted(last, NEXT_PAGE, false);
                if (starts === "unclear")
                    own[at] = doubted(own[at], REST_OR_ROW, true);
            }
            joined.push(rows);
        }
        if (table.openFoot)
            open.push({ rows, index: rows.length - 1, page: table.page });
        byPage.set(table.page, [...(byPage.get(table.page) ?? []), { table, rows, criteria }]);
    }
    for (const { rows, index } of open)
        if (!isHeaderRow(rows[index]))
            rows[index] = doubted(rows[index], OPEN_FOOT, false);
    return joined;
}
async function parsePdf(buffer) {
    const layout = await readPdfLayout(buffer);
    const { tables, outside } = readPdfTables(layout.pages);
    const parsed = collect([...fromTables(pdfTablesJoined(tables), true), ...fromPdfText(outside)], "pdf");
    const crowded = layout.pages.filter((page) => page.horizontal.length + page.vertical.length > MAX_RULES_PER_PAGE).length;
    const unmatched = layout.pages.filter((page) => page.unmatched).length;
    const of = `of ${layout.pageCount} PDF pages`;
    const notes = [
        ...(layout.unread > 0 ? [`${layout.unread} ${of} could not be read, so any rows on them are missing.`] : []),
        ...(layout.beyondLimit > 0 ? [`${layout.beyondLimit} ${of} come after page ${MAX_PDF_PAGES}, where reading stops, so any rows on them are missing.`] : []),
        ...(layout.unplaced > 0 ? [`${layout.unplaced} ${of} have text that is turned or too small to place in a table, so any rows on them are missing.`] : []),
        ...(unmatched > 0 ? [`${unmatched} ${of} have text Malimbe could not match to what is drawn (text that reads right to left, for one), so hidden text was not looked for on them.`] : []),
        ...(crowded > 0 ? [`${crowded} ${of} have too many drawn lines to look for tables on, so no level was taken from them.`] : []),
    ];
    return { ...parsed, problems: [...parsed.problems, ...notes] };
}
function formatFor(path) {
    if (/\.docx$/i.test(path ?? ""))
        return "docx";
    if (/\.pdf$/i.test(path ?? ""))
        return "pdf";
    if (/\.html?$/i.test(path ?? ""))
        return "html";
    return undefined;
}
/** Longer than any path Windows, macOS or Linux takes. */
const MAX_PATH_CHARS = 4096;
const FILE_PROBLEMS = {
    ENOENT: "There is no VPAT file at that path.",
    ENOTDIR: "There is no VPAT file at that path.",
    EISDIR: "The VPAT path is a folder, not a file.",
    EACCES: "The VPAT file could not be opened: access was denied.",
    EPERM: "The VPAT file could not be opened: access was denied.",
    EBUSY: "The VPAT file is in use by another program.",
};
/** The file's bytes, after checks made before any of it is read: a real file, not a device, within the size limit. */
async function fileBytes(path, limit, tooLarge) {
    if (path.includes("\0"))
        throw new Error("The VPAT path is not a valid path.");
    if (path.length > MAX_PATH_CHARS)
        throw new Error("The VPAT path is too long to be a file's path.");
    // A device path (\\.\PhysicalDrive0, \\?\…) is not a report, and reading one can hang or read a disk.
    if (/^[\\/]{2}[.?][\\/]/.test(path))
        throw new Error("The VPAT path is not a file.");
    // \\server\share: opening it makes this computer sign in to that server.
    if (/^[\\/]{2}[^\\/]/.test(path))
        throw new Error("Malimbe reads a VPAT from a folder on this computer, not from a network address. Copy the file to this computer and give that path.");
    try {
        const found = await stat(path);
        if (!found.isFile())
            throw new Error(found.isDirectory() ? FILE_PROBLEMS.EISDIR : "The VPAT path is not a file.");
        if (found.size > limit)
            throw new Error(tooLarge);
        return await readFile(path);
    }
    catch (error) {
        // Node's own errors carry a code, and their messages name paths and system calls: never passed on as they are.
        const code = error.code;
        if (!code)
            throw error;
        throw new Error(FILE_PROBLEMS[code] ?? "The VPAT file could not be opened.", { cause: error });
    }
}
/** Reads a VPAT in the calling thread, with no limit on time. `parseVendorAcr` is the one to call. */
export async function readVendorAcrHere(source) {
    if (!source.path && !source.data)
        throw new Error("A VPAT source needs a path or file data.");
    const format = source.format ?? formatFor(source.path ?? source.name);
    if (!format)
        throw new Error("Use format \"html\", \"docx\", or \"pdf\"; or give a file name ending in .html, .docx, or .pdf.");
    const limit = format === "html" ? MAX_VPAT_HTML_BYTES : MAX_VPAT_BYTES;
    const tooLarge = `The VPAT file is larger than ${limit / 1024 / 1024} MB${format === "html" ? ", the limit for an HTML report" : ""}.`;
    if (source.data && source.data.length > limit)
        throw new Error(tooLarge);
    const buffer = source.data ?? await fileBytes(source.path, limit, tooLarge);
    if (!buffer.length)
        throw new Error("The VPAT file is empty.");
    if (format === "html") {
        const { tables, outside } = htmlRead(buffer);
        return collect([...fromTables(tables), ...fromTextOutsideTables(outside)], format);
    }
    if (format === "docx") {
        const { tables, notes } = docxRead(buffer);
        const parsed = collect(fromTables(tables), format);
        return notes.length ? { ...parsed, problems: [...parsed.problems, ...notes] } : parsed;
    }
    return parsePdf(buffer);
}
const seconds = (ms) => `${ms / 1000} second${ms === 1000 ? "" : "s"}`;
const MB = 1024 * 1024;
function readInWorker(source, limits) {
    return new Promise((resolve, reject) => {
        const worker = new Worker(new URL("./vendorAcrWorker.js", import.meta.url), {
            workerData: source,
            resourceLimits: { maxOldGenerationSizeMb: VPAT_READ_HEAP_MB },
            stdout: true,
            stderr: true,
        });
        const tooMuchMemory = "Reading the VPAT file needed more memory than a report does, so it was stopped.";
        const atStart = process.memoryUsage.rss();
        let done = false;
        const finish = (settle) => {
            if (done)
                return;
            done = true;
            clearTimeout(timer);
            clearInterval(watch);
            void worker.terminate();
            settle();
        };
        const timer = setTimeout(() => finish(() => reject(new Error(`Reading the VPAT file took longer than ${seconds(limits.ms)}, so it was stopped. A report reads in a few seconds; this file may be damaged.`))), limits.ms);
        const watch = setInterval(() => {
            if (process.memoryUsage.rss() - atStart > limits.growthMb * MB)
                finish(() => reject(new Error(tooMuchMemory)));
        }, MEMORY_CHECK_MS);
        worker.stdout.resume();
        worker.stderr.on("data", (chunk) => process.stderr.write(chunk));
        worker.once("message", (reply) => finish(() => (reply.ok ? resolve(reply.parsed) : reject(new Error(reply.message)))));
        worker.once("error", (error) => finish(() => reject(new Error(error.code === "ERR_WORKER_OUT_OF_MEMORY" ? tooMuchMemory : "The VPAT file could not be read.", { cause: error }))));
        worker.once("exit", () => finish(() => reject(new Error("The VPAT file could not be read: the reader stopped without an answer."))));
    });
}
/** The read now running, if any: files are read one at a time, so their memory is watched one at a time. */
let lastRead = Promise.resolve();
/**
 * Reads a VPAT file's claims. The file is read in a worker thread that is stopped after the time
 * limit, or when the process has grown by more memory than a report needs: a small file can be
 * built to take minutes or gigabytes, and the server has to go on answering meanwhile. Reads run
 * one after another. The worker's own output is kept off stdout, which is the MCP stream.
 */
export function parseVendorAcr(source, limits = {}) {
    const given = typeof limits === "number" ? { ms: limits } : limits;
    const read = lastRead.then(() => readInWorker(source, { ms: given.ms ?? VPAT_READ_LIMIT_MS, growthMb: given.growthMb ?? VPAT_READ_GROWTH_MB }));
    lastRead = read.catch(() => undefined);
    return read;
}
