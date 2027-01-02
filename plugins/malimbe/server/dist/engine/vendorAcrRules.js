/**
 * The rules for reading a VPAT's rows. A level is taken only when the row's criterion, its own
 * table's "Conformance Level" heading, the whole level cell and one row to a cell are each
 * established; every other row that states a level is listed as not read, with the reason.
 */
import { oneLine } from "./vendorAcrRows.js";
import { COLUMN_STEP } from "./pdfTables.js";
import { BEFORE_NUMBER, GROUPED, LEVEL_WORDS, doubtfulNumber, keyOf, levelFromCell, namedIn, namesOthers, namesRequirement, otherRowsIn, otherTitle, rowSubject, startsWithReference, titleAfter, titleAlone, titleOf, titleWordsShared, } from "./vendorAcrSubject.js";
const MAX_REMARKS = 1000;
const MAX_QUOTED = 80;
const MAX_ROW_NAME = 90;
// What a VPAT puts under a criterion's title, in the same cell: references to other standards.
const CROSS_REFERENCE = /^(?:also applies to:?$|en\s*301\s*549\b|\(?revised\)?\s*section\s*508|section\s*508\b|[•●○▪‣·*–-]|o(?:\s|$)|\d{1,3}(?:\.\d+)*(?:\s+item\s+[a-z]\))?\s*\(|\(.*\)$|[^()]*\)$)/i;
// A heading or a Section 508 row: it opens a row of its own, of another table or standard.
export const ROW_END = /^(?:chapter \d+:|table \d+:|\d{3}(?:\.\d+)+\s+[a-z])/i;
/** A first cell's number and title, without the references to other standards listed under them. */
function rowName(cell) {
    const lines = cell.split("\n").map(oneLine).filter(Boolean);
    const end = lines.findIndex((line, i) => i > 0 && CROSS_REFERENCE.test(line));
    return lines.slice(0, end < 0 ? lines.length : end).join(" ").slice(0, MAX_ROW_NAME);
}
export function collect(rows, format) {
    const claims = new Map();
    const conflicts = new Map();
    const voided = new Set();
    const problems = [];
    /** Why each criterion's row was not read: the first reason met. */
    const reasons = new Map();
    const note = (key, why) => { if (!reasons.has(key))
        reasons.set(key, why); };
    for (const row of rows) {
        if (!("level" in row) && row.ifUnseen)
            continue;
        if (!("level" in row)) {
            problems.push(`${row.name}: ${row.why}`);
            for (const key of row.voids ?? [])
                voided.add(key);
            for (const key of row.about ?? [])
                note(key, row.why);
            continue;
        }
        const key = keyOf(row);
        const seen = claims.get(key);
        if (!seen)
            claims.set(key, { kind: row.kind, criterion: row.criterion, level: row.level, remarks: row.remarks, ...(row.printed ? { printed: row.printed } : {}) });
        else if (seen.level !== row.level)
            conflicts.set(key, (conflicts.get(key) ?? new Set([seen.level])).add(row.level));
        // A summary table gives the level alone; the row that states it again carries the remarks.
        else if (!seen.remarks && row.remarks)
            claims.set(key, { ...seen, remarks: row.remarks });
    }
    for (const [key, levels] of conflicts) {
        const claim = claims.get(key);
        const why = `the report gives ${[...levels].map((l) => `"${l}"`).join(" and ")}, so neither was taken.`;
        problems.push(`${claim.criterion}: ${why}`);
        note(key, why);
        claims.delete(key);
    }
    for (const key of voided) {
        const claim = claims.get(key);
        if (!claim)
            continue;
        const why = `another row gives "${claim.level}", but the report says more about it in a row that could not be read, so no level was taken.`;
        problems.push(`${claim.criterion}: ${why}`);
        note(key, why);
        claims.delete(key);
    }
    // A row seen with no level beside it says something only when nothing else in the report reads or lists its criterion.
    for (const row of rows) {
        if ("level" in row || !row.ifUnseen || (row.about ?? []).some((key) => claims.has(key) || reasons.has(key)))
            continue;
        problems.push(`${row.name}: ${row.why}`);
        for (const key of row.about ?? [])
            note(key, row.why);
    }
    const unread = [...reasons].filter(([key]) => !claims.has(key)).map(([key, why]) => {
        const at = key.indexOf(":");
        return { kind: key.slice(0, at), criterion: key.slice(at + 1), why };
    });
    return { format, claims: [...claims.values()], problems: [...new Set(problems)], unread };
}
/** What a VPAT template puts in a row that makes no claim of its own: a chapter heading, or a pointer to another table. */
const NO_CLAIM = /no response required|^see\s+(?:information\s+in\s+)?(?:wcag\b|(?:clauses?\s+)?\d)/i;
/** A heading cell that speaks of the level: "Conformance Level" anywhere in it, or the whole of it "Conformance", "Level of Conformance" or "Conformance Status". */
const LEVEL_HEADING = /\bconformance\s+level\b|^(?:level\s+of\s+)?conformance(?:\s+status)?$/i;
/**
 * The level column's heading as a VPAT writes it: "Conformance Level" with at most a standard's name
 * before it and a mark, a colon or a bracket after it ("WCAG Conformance Level", "Conformance Level *",
 * "Conformance Level (Web)"), or a sortable table's arrow. Other words make it another column: "Previous Conformance Level",
 * "Conformance Level Remediation status".
 */
const PLAIN_LEVEL_HEADING = /^(?:(?:wcag|en\s*301\s*549|vpat)(?:\s+[\d.]+)?\s+)?conformance\s+level\s*(?:[*†‡§:.\d\u2191\u2193\u2195\u21c5\u21f5\u25b2-\u25bf]|\([^()]*\))*$|^(?:level\s+of\s+)?conformance(?:\s+status)?$/i;
/** Words that make a level heading another time's or another plan's level, also in brackets: "Conformance Level (previous)". */
const OTHER_LEVEL = /\b(?:previous|prior|former|old|last|earlier|target|planned|future|revised|draft|proposed|original|was)\b/i;
/** What the columns after the level's are headed in a VPAT table: remarks. Any other heading there may be a second column of levels. */
const PLAIN_HEADING = /^(?:remarks?|explanations?|comments?|notes?)\b/i;
/** A remarks heading that speaks of a level may hold one: "Remarks (2024: current level)". */
const SPEAKS_OF_LEVEL = /\b(?:levels?|conformance|status)\b/i;
/** What the first column of a table of criteria or clauses is headed. Under any other heading ("Product version") a number is not known to be one. */
const ROWS_HEADING = /^(?:(?:success\s+)?criteri(?:a|on)|sc(?:\s*(?:#|no\.?|numbers?|names?|titles?))?$|clauses?|wcag\b|en\s*301\s*549|requirements?|provisions?|guidelines?|standards?|sections?|chapters?|checkpoints?|no\.?$|numbers?$|#$|id$|ref(?:erence)?s?\.?$)/i;
/** The first cell of a header row, whatever its other columns are called. */
export const CRITERIA_HEADING = /^criteri(?:a|on)\b/i;
/** A Section 508 row ("302.1 Without Vision"): not read, by design. */
const SECTION_508_ROW = /^\d{3}(?:\.\d+)*(?:\s|$)/;
const hasLevelColumn = (heading) => typeof heading === "object" && "from" in heading;
const NO_HEADING = "Malimbe found no \"Conformance Level\" heading over this row's table, so it can't tell which column holds the level.";
const SEVERAL_HEADINGS = "more than one column is headed Conformance Level, so no level was taken.";
const LEVEL_FIRST = "the table's Conformance Level column comes before its criteria, so its rows were not read.";
const LEVEL_BEFORE = "a column before the Conformance Level column also states a level, so no level was taken.";
/** A provision of Section 508 by its number: "302.1 Without Vision", "1194.21(a)"; or a section by its number and title. "365 desktop" is neither. */
const PROVISION = new RegExp(`^(?:§+\\s*)?(?:(?:30[1-3]|40\\d|41[0-5]|50[1-4]|60[1-3]|1194)\\.\\d|(?:${[
    "[3-6]01 General", "302 Functional", "402 Closed", "403 Biometrics", "404 Preservation", "405 Privacy", "406 Standard", "407 Operable", "408 Display",
    "409 Status", "410 Color", "411 Audible", "412 ICT", "413 Closed", "414 Audio", "415 User", "502 Interoperability", "503 Applications", "504 Authoring",
    "602 Support Doc", "603 Support Serv",
].join("|")}))`, "i");
/** True for a row about another requirement than the one above it: "*1.2.4 Captions", a provision of Section 508. */
const namesAnother = (first) => PROVISION.test(first) || namesRequirement(first);
const NAMED_UNDER = "the row states a level and has no criterion number of its own. It may be part of the row above, so no level was taken for that row either.";
const OUT_OF_COLUMNS = "the row has a level, but the words in its Conformance Level column are not a level. Its cells may be out of their columns, so no level was taken from it.";
const OTHER_HEADINGS = "a row above it has no criterion number and other words in the Conformance Level column. It may be a new row of headings, so no level was taken from the rows under it.";
const SEVERAL_CELLS = "more than one cell sits under the Conformance Level heading, so no level was taken.";
const GROUP = "the row names more than one criterion or clause, so no level was taken.";
const NO_NUMBER = "the row has a level, but its first cell does not start with a criterion or clause number.";
const PART_OF_ABOVE = "the row has text in the Conformance Level column and no criterion of its own. It may be part of the row above, so no level was taken for that row either.";
const CUT_ROW = "it starts with a reference to another standard, not with a criterion and its title. It may be the rest of a row cut by a page break, so no level was taken.";
/** The level column a header row names, or why it names none for sure; undefined when the row is not a header row. */
export function headingOf(cells) {
    const headed = cells.filter((cell) => LEVEL_HEADING.test(oneLine(cell.text)));
    if (!headed.length)
        return undefined;
    if (headed.length > 1)
        return { doubt: SEVERAL_HEADINGS };
    if (headed[0] === cells[0])
        return { doubt: LEVEL_FIRST, unnamed: true };
    const heading = oneLine(headed[0].text);
    if (!PLAIN_LEVEL_HEADING.test(heading) || OTHER_LEVEL.test(heading)) {
        return { doubt: `the table's level column is headed "${heading.slice(0, MAX_QUOTED)}", which is more than "Conformance Level", so no level was taken.` };
    }
    const first = oneLine(cells[0]?.text ?? "");
    if (first && !ROWS_HEADING.test(first))
        return { doubt: `the table's first column is headed "${first.slice(0, MAX_QUOTED)}", not criteria or clauses, so its rows were not read.`, unnamed: true };
    // Columns before the level's name the row (its title, its part of the product); one after it holds remarks, or may hold another level.
    const plain = (text) => PLAIN_HEADING.test(text) && !SPEAKS_OF_LEVEL.test(text);
    const other = cells.find((cell) => cell.at > headed[0].at && cell !== headed[0] && oneLine(cell.text) && !plain(oneLine(cell.text)));
    if (other)
        return { doubt: `the table also has a column headed "${oneLine(other.text).slice(0, MAX_QUOTED)}", which may hold a level of its own, so no level was taken.` };
    return { from: headed[0].at, to: headed[0].at + headed[0].span };
}
/** True when a cell may hold a level: it reads as one, has a level's words in it, or cannot be read for sure. */
const statesLevel = (cell) => levelFromCell(cell.text) !== undefined || LEVEL_WORDS.test(oneLine(cell.text)) || cell.unsure !== undefined;
const firstLineOf = (cell) => cell.split("\n").map(oneLine).find(Boolean) ?? "";
const cellsUnder = (cells, heading) => cells.filter((cell, i) => i > 0 && cell.at < heading.to && cell.at + cell.span > heading.from);
/** The cells of `row` in the level column that the last header row of `table` names; none when it names no such column. */
export function levelCellsIn(table, row) {
    const heading = [...table].reverse().map(headingOf).find((found) => found !== undefined);
    return heading && hasLevelColumn(heading) ? cellsUnder(row, heading) : [];
}
/** Why a row's number cannot be taken as its criterion or clause, or undefined: a footnote mark read as a digit, or a title that is another's. */
function numberDoubt(cells, subject, heading, previous) {
    const before = hasLevelColumn(heading) ? cells.filter((cell, i) => i > 0 && cell.at < heading.from) : [];
    const said = [rowName(cells[0].text), ...before.map((cell) => cell.text)].join(" ");
    // The title alone: the number's own digits are not words of it.
    const title = [rowName(cells[0].text).replace(BEFORE_NUMBER, "").replace(/^[\d.]+/, ""), ...before.map((cell) => cell.text)].join(" ");
    return doubtfulNumber(subject, said, previous) ?? otherTitle(subject, title);
}
/** One numbered row of a table that has a header row. `doubt` is why its number cannot be trusted, if it cannot. */
function readRow(cells, subject, heading, doubt) {
    const key = keyOf(subject);
    const name = rowName(cells[0].text);
    // A row is about its own criterion unless told otherwise; `about` is [] where the number is in doubt.
    const unread = (why, voids = [], about = [key]) => [{ name, why, ...(voids.length ? { voids } : {}), ...(about.length ? { about } : {}) }];
    const firstLine = firstLineOf(cells[0].text);
    if (!hasLevelColumn(heading)) {
        const known = !doubt && !heading.unnamed;
        return cells.some(statesLevel) ? unread(heading.doubt, known ? [key] : [], known ? [key] : []) : [];
    }
    const under = cellsUnder(cells, heading);
    const underText = oneLine(under.map((cell) => cell.text).join(" "));
    // "See WCAG 2.x section" makes no claim; "See WCAG 1.1.1: Does Not Support" does, and is listed below.
    if (NO_CLAIM.test(underText) && !LEVEL_WORDS.test(underText))
        return [];
    if (namesOthers(firstLine))
        return unread(GROUP, namedIn(firstLine), []);
    // Two rows the table's own lines did not separate: the level cell may be either row's.
    const others = otherRowsIn(cells[0].text);
    if (others.length) {
        const numbers = others.map((other) => other.criterion).join(", ");
        const all = [key, ...others.map(keyOf)];
        return unread(`its cell also holds ${numbers}, ${others.length === 1 ? "a row" : "rows"} of ${others.length === 1 ? "its" : "their"} own, so no level was taken for any of them.`, all, doubt ? [] : all);
    }
    if (doubt)
        return unread(doubt, [], []);
    const before = cells.filter((cell, i) => i > 0 && cell.at < heading.from);
    const unsure = [cells[0], ...before, ...under].find((cell) => cell.unsure)?.unsure;
    // Text that cannot be placed for sure in the first cell leaves the row's own number in doubt.
    if (unsure)
        return unread(unsure, [key], cells[0].unsure ? [] : [key]);
    // "1.1.1 | Does Not Support | Supports" under "Criteria | Status | Conformance Level": two levels for one row.
    if (before.some((cell) => cell.at + cell.span <= heading.from && levelFromCell(cell.text) !== undefined))
        return unread(LEVEL_BEFORE, [key]);
    if (under.length > 1)
        return unread(SEVERAL_CELLS, under.some((cell) => oneLine(cell.text)) ? [key] : []);
    const said = oneLine(under[0]?.text ?? "");
    if (!said)
        return unread("the level cell is empty, or merged with another row's.");
    const level = levelFromCell(under[0].text);
    if (!level)
        return unread(`the level cell says "${said.slice(0, MAX_QUOTED)}". That is not one of the VPAT's levels on its own, so no level was taken.`, [key]);
    const after = cells.slice(cells.indexOf(under[0]) + 1);
    return [{ kind: subject.kind, criterion: subject.criterion, level, remarks: oneLine(after.map((cell) => cell.text).join(" ")).slice(0, MAX_REMARKS), printed: name }];
}
/**
 * A row with no number of its own. With nothing in its first cell, anything in the level column may
 * be more of the level of the row above ("Does Not Support (iOS)", "with exceptions"), so that row
 * is not read either. With a name of its own it is listed when it states a level.
 */
function unnumberedRow(cells, heading, above) {
    if (!hasLevelColumn(heading)) {
        // Under a heading that gives no level column, a row with a criterion in a later cell and a level is listed:
        // "Supports | 1.1.1 Non-text Content". A row of counts ("Supports | 19 | 2") names no criterion.
        if (heading === "none" || !cells.some(statesLevel) || !cells.some((cell) => rowSubject(cell.text)))
            return [];
        return [{ name: oneLine(cells.map((cell) => cell.text).filter(Boolean).join(" | ")).slice(0, MAX_ROW_NAME), why: heading.doubt }];
    }
    const under = cellsUnder(cells, heading);
    const underText = oneLine(under.map((cell) => cell.text).join(" "));
    const first = oneLine(cells[0]?.text ?? "");
    if ((SECTION_508_ROW.test(first) && (PROVISION.test(first) || !LEVEL_WORDS.test(underText))) || (NO_CLAIM.test(underText) && !LEVEL_WORDS.test(underText)))
        return [];
    const name = oneLine(cells.filter((cell) => cell.at < heading.from).map((cell) => cell.text).join(" ")).slice(0, MAX_ROW_NAME);
    if (!first && above) {
        if (!underText && !under.some((cell) => cell.unsure))
            return [];
        return [{ name: name || `The row under ${above.split(":")[1]}`, why: PART_OF_ABOVE, voids: [above] }];
    }
    if (!under.some(statesLevel))
        return [];
    // "iOS app | Does Not Support" under "1.1.1 | Supports": the row above does not say all of its level.
    // Any name may be a part of the row above, with a number in it or not: "iOS 17.2 app", "2.0 app", "365 desktop".
    return [{ name: name || "A row with no text before its level", ...(above ? { why: NAMED_UNDER, voids: [above] } : { why: NO_NUMBER }) }];
}
const SAYS_CLAUSE = /^(?:clause|EN\s*301\s*549)\b/i;
/**
 * True for a row under a WCAG criterion whose "clause number" may be a product's version: "11.5 iOS",
 * "13.1 Ventura", "4.2". It states a level, and no word beside the number is in the clause's title.
 * Under another clause such a row is a clause: editions of EN 301 549 give one number different titles.
 * So is a row that says it is one: "Clause 5.2".
 */
function versionNotClause(cells, subject, heading, above) {
    if (subject.kind !== "en" || !above.startsWith("wcag:") || !/^\d+\.\d+$/.test(subject.criterion))
        return false;
    if (SAYS_CLAUSE.test(oneLine(cells[0]?.text ?? "")))
        return false;
    const name = oneLine([subject.rest, ...cells.slice(1).filter((cell) => cell.at < heading.from).map((cell) => cell.text)].join(" "));
    return cellsUnder(cells, heading).some(statesLevel) && titleWordsShared(name, keyOf(subject)) === 0;
}
/** True for a row of words, with no number, whose level column holds words that are not a level: headings of another kind. */
function otherHeadings(cells, heading) {
    const first = oneLine(cells[0]?.text ?? "");
    const underText = oneLine(cellsUnder(cells, heading).map((cell) => cell.text).join(" "));
    return Boolean(first) && Boolean(underText) && !SECTION_508_ROW.test(first) && !ROW_END.test(first) && !LEVEL_WORDS.test(underText) && !NO_CLAIM.test(underText);
}
const sameLevelColumn = (one, other) => hasLevelColumn(one) && hasLevelColumn(other) && one.from === other.from && one.to === other.to;
/**
 * Each table's rows. The level cell is the one under that table's own "Conformance Level" heading,
 * by the columns it covers; a table without the heading gives no level.
 */
export function fromTables(tables, levelMayBeOutside = false) {
    return tables.flatMap((rows) => {
        let heading = "none";
        // The numbered row before this one, and the numbered row directly above an unnumbered one, if nothing came between.
        let previous;
        let above;
        const newHeading = (next) => {
            // The same heading again (a table's header repeated on its next page) does not end the run of rows.
            if (!sameLevelColumn(heading, next))
                previous = above = undefined;
            heading = next;
            return [];
        };
        return rows.flatMap((cells) => {
            const first = cells[0]?.text ?? "";
            const subject = rowSubject(first);
            if (!subject) {
                const own = headingOf(cells);
                if (own)
                    return newHeading(own);
                if (CRITERIA_HEADING.test(oneLine(first)))
                    return newHeading("none");
                if (hasLevelColumn(heading) && otherHeadings(cells, heading)) {
                    newHeading({ doubt: OTHER_HEADINGS });
                    return cells.some(statesLevel) ? [{ name: oneLine(first).slice(0, MAX_ROW_NAME), why: OUT_OF_COLUMNS }] : [];
                }
                // A row about another requirement ends the rows under the one before it.
                if (namesAnother(oneLine(first)))
                    above = undefined;
                return unnumberedRow(cells, heading, above);
            }
            const name = rowName(first);
            // "10.1.4.3 (Non-web document)" with a level: the rest of a row, not a row.
            if (startsWithReference(first)) {
                return cells.some(statesLevel) ? [{ name, why: CUT_ROW, voids: [keyOf(subject), ...(above ? [above] : [])] }] : [];
            }
            if (above && hasLevelColumn(heading) && versionNotClause(cells, subject, heading, above)) {
                // It may still be the clause: a level stated for that clause elsewhere is then in doubt as well.
                return unnumberedRow(cells, heading, above).map((row) => ("why" in row ? { ...row, voids: [...(row.voids ?? []), keyOf(subject)] } : row));
            }
            const doubt = numberDoubt(cells, subject, heading, previous);
            previous = subject;
            above = keyOf(subject);
            if (heading !== "none")
                return readRow(cells, subject, heading, doubt);
            const titled = !doubt && titleAlone(rowSubject(firstLineOf(first))?.rest ?? "", keyOf(subject));
            if (!cells.some(statesLevel)) {
                // A PDF's drawn lines may box the criteria alone: the row is there, and its level is not in it.
                return levelMayBeOutside && titled ? [{ name, why: NO_LEVEL_BESIDE, about: [keyOf(subject)], ifUnseen: true }] : [];
            }
            const known = !cells[0].unsure && !namesOthers(firstLineOf(first)) && !otherRowsIn(first).length && !doubt;
            return [{ name, why: NO_HEADING, ...(known ? { about: [keyOf(subject)] } : {}) }];
        });
    });
}
const OUTSIDE_TABLE = "the report names it outside a table, where Malimbe reads no level.";
/** A title, then its number: "Contrast (Minimum) (1.4.3)", "Contrast (Minimum) – 1.4.3". "Keyboard 2.1.1" may be a product's version. */
const TITLE_FIRST = /^([A-Z].*?)\s*(?:\(|[-\u2013\u2014:]\s)\s*(?:SC\s+)?(\d\.\d{1,2}\.\d{1,2})\)?$/;
const LEVEL_AT_END = /\s*\((?:level\s+)?a{1,3}\)$/i;
/** The ways a line may name a criterion: number and title as written, run together or the other way round, or the title on the next line. */
function namings(line, next = "") {
    const named = line.replace(LEVEL_AT_END, "");
    const turned = TITLE_FIRST.exec(named);
    const title = next.replace(LEVEL_AT_END, "");
    // Under a number that stands alone, only the criterion's own title says that the number is one, not a version.
    const number = /^(?:SC\s+)?(\d\.\d{1,2}\.\d{1,2})$/.exec(named)?.[1];
    const alone = number !== undefined && titleAlone(title, `wcag:${number}`);
    return [
        line.replace(/^(\d\.\d{1,2}\.\d{1,2})(?=[A-Z])/, "$1 "),
        ...(turned ? [`${turned[2]} ${turned[1]}`] : []),
        ...(alone ? [`${number} ${title}`] : []),
    ];
}
/**
 * A criterion named in an HTML page's text outside its tables by its number and its own title
 * (a definition list, a grid of <div>s, a list). No level is taken from such text. The
 * criterion is listed only when nothing else in the report reads or lists it, so a list of contents
 * over a table says nothing.
 */
export function fromTextOutsideTables(lines) {
    return lines.flatMap((line, index) => namings(line, lines[index + 1]).flatMap((naming) => {
        const subject = rowSubject(naming);
        if (!subject || GROUPED.test(subject.rest) || titleAfter(subject.rest) === undefined)
            return [];
        const title = titleOf(keyOf(subject));
        const own = title !== undefined && !otherTitle(subject, subject.rest) && !doubtfulNumber(subject, subject.rest, undefined);
        return own ? [{ name: `${subject.criterion} ${title}`, why: OUTSIDE_TABLE, about: [keyOf(subject)], ifUnseen: true }] : [];
    }));
}
/**
 * A borderless row runs from its criterion's line to the next criterion's, and no further than this
 * many lines: the references listed under a title take a dozen, and the level may be centred beside any of them.
 */
const BORDERLESS_ROW_LINES = 40;
const NO_LEVEL_BESIDE = "the report has a row for it, but Malimbe found no level beside it. The row may be cut by a page break, or its level may be outside the table's drawn borders.";
const NO_BORDERS = "it is not in a table with drawn borders that Malimbe can follow, so Malimbe cannot tell which level is its own.";
/** A piece of a level on its own between two column steps: "Not" over "Applicable", beside other columns' text. */
const LEVEL_PIECE = /^(?:(?:partially|supports?|does|not|applicable|evaluated)\s*)+$/i;
const levelInColumns = (lines) => LEVEL_WORDS.test(lines.flatMap((line) => line.split(COLUMN_STEP)).map(oneLine).filter((piece) => LEVEL_PIECE.test(piece)).join(" "));
/**
 * Text outside every bordered table runs a row's cells together, and nothing on the page says where
 * one cell ends. A line that starts a criterion's row and has a level on it, on the line above or
 * on the lines before the next row is listed as not read; no level is taken from such text.
 */
export function fromPdfText(stepped) {
    // A line with its columns closed up, so that a level counts as a row's only where it directly follows the first cell's text.
    const lines = stepped.map((line) => line.split(COLUMN_STEP).join(""));
    // A row's number may stand in a column of its own, and a justified title is spread as wide as columns are:
    // where a row starts is read with each step as a space.
    const starts = stepped.flatMap((line, index) => {
        const subject = rowSubject(line.split(COLUMN_STEP).join(" "));
        const rowLike = subject && !GROUPED.test(subject.rest) && (titleAfter(subject.rest) !== undefined || (subject.kind === "wcag" && !subject.rest));
        return rowLike ? [{ index, subject }] : [];
    });
    return starts.flatMap(({ index, subject }, n) => {
        const toNextRow = lines.slice(index, Math.min(starts[n + 1]?.index ?? lines.length, index + BORDERLESS_ROW_LINES));
        const end = toNextRow.findIndex((line, i) => i > 0 && ROW_END.test(line));
        const block = end < 0 ? toNextRow : toNextRow.slice(0, end);
        // The line above counts unless it is another row's own line.
        const above = index > 0 && starts[n - 1]?.index !== index - 1 ? lines[index - 1] : "";
        // Joined: a level wrapped over two lines ("Not" / "Applicable") is still a level.
        const title = titleOf(keyOf(subject));
        const known = !doubtfulNumber(subject, subject.rest, undefined);
        const name = title ? `${subject.criterion} ${title}` : subject.criterion;
        const from = above ? index - 1 : index;
        if (!LEVEL_WORDS.test([above, ...block].join(" ")) && !levelInColumns(stepped.slice(from, index + block.length))) {
            // Its own title on its own line or in its own column, and no level near: the rest of the row may be on the next page.
            const inColumn = rowSubject(stepped[index].split(COLUMN_STEP)[0])?.rest ?? "";
            return known && (titleAlone(subject.rest, keyOf(subject)) || titleAlone(inColumn, keyOf(subject))) ? [{ name, why: NO_LEVEL_BESIDE, about: [keyOf(subject)], ifUnseen: true }] : [];
        }
        return [{ name, why: NO_BORDERS, voids: [keyOf(subject)], ...(known ? { about: [keyOf(subject)] } : {}) }];
    });
}
