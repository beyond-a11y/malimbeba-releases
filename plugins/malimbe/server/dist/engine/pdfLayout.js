/**
 * Where a PDF's text and drawn rules sit on each page. Coordinates have the page's top left as
 * the origin and grow to the right and downwards, whatever the page's rotation.
 */
import { multiply, overlaps, readPaint, squash } from "./pdfPaint.js";
export const MAX_PDF_PAGES = 500;
/** Text smaller than this cannot be told apart from its neighbours by the distances the tables are found with. */
const MIN_TEXT_SIZE = 4;
/** Upright text leans by no more than this share of its width per unit (about six degrees). */
const MAX_LEAN = 0.1;
/**
 * The runs of the drawing list that each text item was shown by, in the items' order. Undefined when
 * the page's text and its drawing list do not give the same characters in the same order (text that
 * reads right to left, for one): then nothing can be said about how any of its text is painted.
 */
function runsOfItems(items, runs) {
    const found = [];
    let run = 0;
    let used = 0;
    for (const item of items) {
        const own = [];
        for (let need = squash(item.str ?? ""); need;) {
            const rest = runs[run]?.chars.slice(used) ?? "";
            const take = Math.min(rest.length, need.length);
            if (!take || rest.slice(0, take) !== need.slice(0, take))
                return undefined;
            own.push(runs[run]);
            need = need.slice(take);
            used = take < rest.length ? used + take : 0;
            if (!used)
                run += 1;
        }
        found.push(own);
    }
    return run === runs.length ? found : undefined;
}
const PAPER = [255, 255, 255];
/** Share of a text's size from its baseline up to the top of its capitals: the part of its line that its letters fill. */
const CAP_HEIGHT = 0.7;
/** Two colours no further apart than this in any of red, green and blue (of 255) cannot be told apart as text on a ground. */
const SAME_COLOUR = 16;
/** An area painted over text hides it when it covers this share of the letters' height, over this share of the text's size along the line (about one letter). */
const COVER_DEPTH = 0.5;
const COVER_REACH = 0.5;
function covers(paint, letters, size) {
    const along = Math.min(paint.right, letters.right) - Math.max(paint.left, letters.left);
    const deep = Math.min(paint.bottom, letters.bottom) - Math.max(paint.top, letters.top);
    return along >= Math.min(size * COVER_REACH, letters.right - letters.left) && deep >= (letters.bottom - letters.top) * COVER_DEPTH;
}
/**
 * True when a run is the colour of what is behind it. What is behind is known in two cases only:
 * nothing was painted there before the run (the paper), or the last thing painted there is one
 * opaque colour under a letter or more of the text. In every other case nothing is said.
 */
function sameAsBehind(run, letters, size, near) {
    if (!run.colour)
        return false;
    const under = near.filter((paint) => paint.order < run.order).at(-1);
    const behind = !under ? PAPER : under.solid && covers(under.box, letters, size) ? under.solid : undefined;
    if (!behind)
        return false;
    return run.colour.every((part, i) => Math.abs((part - behind[i]) * run.alpha) <= SAME_COLOUR);
}
/**
 * True when some of an item's text cannot be seen: painted with nothing (invisible mode, fully
 * transparent), outside the clip, the colour of what is behind it, or under an opaque area painted
 * after all of it. Each is certain where it is reported; what is not certain is not reported.
 */
function isHidden(item, runs, paints) {
    if (!runs.length || item.width <= 0)
        return false;
    const letters = { left: item.x, right: item.x + item.width, top: item.y - item.height * CAP_HEIGHT, bottom: item.y };
    const near = paints.filter((paint) => overlaps(paint.box, letters));
    const last = Math.max(...runs.map((run) => run.order));
    if (near.some((paint) => paint.solid && paint.order > last && covers(paint.box, letters, item.height)))
        return true;
    return runs.some((run) => run.alpha === 0 || !overlaps(run.clip, letters) || sameAsBehind(run, letters, item.height, near));
}
/** A page's text, and how many of its pieces are turned or too small to place in a table's cells. */
function textItems(items, toPage, paint) {
    let unplaced = 0;
    const shownBy = runsOfItems(items, paint.runs);
    const placed = items.flatMap((item, index) => {
        if (!item.str?.trim() || !item.transform)
            return [];
        const onPage = multiply(toPage, item.transform);
        const upright = onPage[0] > 0 && Math.abs(onPage[1]) <= onPage[0] * MAX_LEAN;
        const height = item.height || Math.hypot(item.transform[2], item.transform[3]);
        const placed = { x: onPage[4], y: onPage[5], width: item.width ?? 0, height, text: item.str };
        if (upright && Math.hypot(onPage[2], onPage[3]) >= MIN_TEXT_SIZE) {
            return [shownBy && isHidden(placed, shownBy[index], paint.paints) ? { ...placed, hidden: true } : placed];
        }
        // Kept only to mark where it starts: a slanted stamp over a cell is not what the cell says.
        unplaced += 1;
        return [{ ...placed, unplaced: true }];
    });
    return { items: placed, unplaced, matched: shownBy !== undefined };
}
const UNREADABLE = "The PDF has no extracted text or could not be read; it may be scanned.";
const LOCKED = "The PDF is protected with a password, so it could not be read.";
const reasonOf = (error) => (error instanceof Error ? error.message : String(error));
/**
 * False when a page's drawing list shows no text at all. With text on the page, that means the list
 * stopped early (seen with a PDF.js build on a Node version it does not support): its table lines are
 * missing too, and reading on would quietly fall back to a weaker reading.
 */
export function textIsDrawn(list, ops) {
    const shows = new Set([ops.showText, ops.showSpacedText, ops.nextLineShowText, ops.nextLineSetSpacingShowText]);
    return Array.from(list.fnArray).some((step) => shows.has(step));
}
/**
 * True unless a font is known to be an ordinary one. The letters of a Type 3 font are drawings,
 * which may set their own colours, so the fill colour around them says nothing about how they look.
 */
function drawnFonts(page) {
    const known = new Map();
    const drawn = (font) => {
        try {
            return !font || !page.commonObjs.has(font) || page.commonObjs.get(font)?.isType3Font !== false;
        }
        catch {
            return true;
        }
    };
    return (font) => known.get(font) ?? known.set(font, drawn(font)).get(font);
}
/** Which layers are shown, as the document's own settings have them: a layer nothing is known about is shown. */
async function shownLayers(doc) {
    const layers = await doc.getOptionalContentConfig().catch(() => undefined);
    return (layer) => {
        try {
            return layers?.isVisible?.(layer) ?? true;
        }
        catch {
            return true;
        }
    };
}
/** One page's text and rules, or "unplaced" when most of its text is turned or too small. */
async function readPage(page, number, ops, layerShown) {
    const viewport = page.getViewport({ scale: 1 });
    const content = await page.getTextContent();
    const list = await page.getOperatorList();
    const paint = readPaint(list, ops, viewport.transform, viewport, { drawnFont: drawnFonts(page), layerShown });
    const text = textItems(content.items, viewport.transform, paint);
    if (text.unplaced > text.items.length / 2)
        return "unplaced";
    if (text.items.length && !textIsDrawn(list, ops))
        throw new Error("The page's drawing list stops before its text.");
    return { number, items: text.items, horizontal: paint.horizontal, vertical: paint.vertical, slanted: paint.slanted, ...(text.matched ? {} : { unmatched: true }) };
}
export async function readPdfLayout(buffer) {
    // Loaded here, not at start-up: the PDF reader is large and most sessions never open a PDF.
    const { getDocumentProxy, getResolvedPDFJS } = await import("unpdf");
    const pages = [];
    let pageCount = 0;
    let unplaced = 0;
    let doc;
    try {
        const ops = (await getResolvedPDFJS()).OPS;
        // verbosity 0: pdf.js writes its warnings with console.log, and stdout is the MCP stream.
        // isEvalSupported false: a function inside the file is interpreted, never compiled to JavaScript.
        doc = await getDocumentProxy(new Uint8Array(buffer), { verbosity: 0, isEvalSupported: false });
        pageCount = doc.numPages;
        const layerShown = await shownLayers(doc);
        for (let number = 1; number <= Math.min(pageCount, MAX_PDF_PAGES); number++) {
            try {
                const page = await readPage(await doc.getPage(number), number, ops, layerShown);
                if (page === "unplaced")
                    unplaced += 1;
                else
                    pages.push(page);
            }
            catch (error) {
                // Counted below as not read, and the reason goes to the log: never passed over in silence.
                console.error(`malimbeba: PDF page ${number} could not be read: ${reasonOf(error)}`);
            }
        }
    }
    catch (error) {
        const locked = error?.name === "PasswordException";
        throw new Error(locked ? LOCKED : UNREADABLE, { cause: error });
    }
    finally {
        // Frees the document's memory now; the reading is complete either way, so a failure here changes nothing.
        await doc?.destroy().catch((error) => console.error(`malimbeba: PDF not released: ${reasonOf(error)}`));
    }
    if (pageCount > 0 && !pages.length && !unplaced)
        throw new Error(UNREADABLE);
    if (!unplaced && !pages.some((page) => page.items.length))
        throw new Error("The PDF has no extracted text; it may be scanned.");
    const beyondLimit = Math.max(0, pageCount - MAX_PDF_PAGES);
    return { pages, pageCount, unread: pageCount - beyondLimit - pages.length - unplaced, unplaced, beyondLimit };
}
