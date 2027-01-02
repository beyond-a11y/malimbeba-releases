/**
 * What a VPAT row is about and what level its cell states: the criterion or clause a first cell
 * starts with, the titles Malimbe knows them by, the marks and references a report puts round a
 * number, and the one level a level cell may hold. Nothing here decides whether a row is read;
 * vendorAcrRules.ts does that.
 */
import { oneLine } from "./vendorAcrRows.js";
import { WCAG_COVERAGE } from "../rules/wcagCoverage.js";
import { EN_DATA } from "../rules/en301549Data.js";
const LEVELS = [
    "Partially Supports",
    "Does Not Support",
    "Not Applicable",
    "Not Evaluated",
    "Supports",
];
// In PDF text a level keeps its capital first letter; VPATs often write "Partially supports".
export const LEVEL_WORDS = new RegExp(LEVELS.map((level) => level.replace(/(?<= )[A-Z]/g, (c) => `[${c}${c.toLowerCase()}]`)).join("|"));
export function normalizeVendorLevel(value) {
    const normalized = value.replace(/\s+/g, " ").trim().toLowerCase();
    return LEVELS.find((level) => level.toLowerCase() === normalized);
}
/** How many success criteria each WCAG 2.x guideline has, 4.1.1 included (WCAG 2.2 keeps its number). */
const WCAG_GUIDELINES = {
    "1.1": 1, "1.2": 9, "1.3": 6, "1.4": 13, "2.1": 4, "2.2": 6, "2.3": 3, "2.4": 13, "2.5": 8, "3.1": 6, "3.2": 6, "3.3": 9, "4.1": 3,
};
const WCAG_NUMBERS = new Set(Object.entries(WCAG_GUIDELINES).flatMap(([guideline, count]) => Array.from({ length: count }, (_, i) => `${guideline}.${i + 1}`)));
export const keyOf = (subject) => `${subject.kind}:${subject.criterion}`;
/** Words a report may put before a row's number. */
export const BEFORE_NUMBER = /^(?:(?:EN\s*301\s*549|WCAG(?:\s+2\.[0-2])?|SC|(?:Success\s+)?Criteri(?:on|a)|Clause)\s*:?\s+)*/i;
/** The criterion or clause number a row is about: the one its first cell starts with. */
export function rowSubject(cell) {
    const text = cell.trim().replace(BEFORE_NUMBER, "");
    // A full stop may close the number ("1.2.4. Captions"); a digit or another part after it may not.
    const wcag = /^([1-4]\.\d\.\d{1,2})(?!\d|\.\d)/.exec(text);
    if (wcag && WCAG_NUMBERS.has(wcag[1]))
        return { kind: "wcag", criterion: wcag[1], rest: text.slice(wcag[0].length) };
    const en = /^((?:[4-9]|1[0-3])(?:\.\d{1,2}){1,5})(?!\d|\.\d)(\s+item\s+[a-z]\))?/i.exec(text);
    // A part that is 0 or starts with it is not read as a clause: "5.2.0" is a version number. V4.1.1's 6.0.2 to 6.0.8 are
    // left unread by this; a row that states a level for one of them is listed as having no number.
    if (!en || /\.0/.test(en[1]))
        return undefined;
    const item = en[2] ? ` ${oneLine(en[2]).toLowerCase()}` : "";
    return { kind: "en", criterion: en[1] + item, rest: text.slice(en[0].length) };
}
/** WCAG criteria above Level AA whose number is another criterion's with one more digit. */
const MORE_TITLES = [
    ["wcag:2.4.10", "Section Headings"],
    ["wcag:2.4.12", "Focus Not Obscured (Enhanced)"],
    ["wcag:2.4.13", "Focus Appearance"],
];
const TITLES = (() => {
    const titles = new Map();
    const add = (key, title) => { titles.set(key, [...(titles.get(key) ?? []), title]); };
    for (const c of WCAG_COVERAGE)
        add(`wcag:${c.criterion}`, c.name);
    for (const data of Object.values(EN_DATA))
        for (const row of data.rows)
            add(`en:${row.clause}`, row.title);
    for (const [key, title] of MORE_TITLES)
        if (!titles.has(key))
            add(key, title);
    return titles;
})();
/** The title Malimbe knows a criterion or clause by, given its key. */
export const titleOf = (key) => TITLES.get(key)?.[0];
const SMALL_WORDS = new Set(["and", "the", "for", "with", "not", "level", "non"]);
const wordsOf = (text) => new Set(text.toLowerCase().split(/[^a-z0-9]+/).filter((word) => word.length > 2 && !SMALL_WORDS.has(word)));
/** How many words of `title` the row's own words have. A word cut short counts: "Seq" for "Sequence". */
function wordsShared(said, title) {
    const words = [...wordsOf(said)];
    return [...wordsOf(title)].filter((word) => words.some((own) => word.startsWith(own) || own.startsWith(word))).length;
}
/** How many words of a known title of `key` the row's own title has; the most, over the editions' titles. */
export const titleWordsShared = (said, key) => Math.max(0, ...(TITLES.get(key) ?? []).map((title) => wordsShared(said, title)));
/** True when a name has a requirement's number with words of that requirement's title after it: "*1.2.5 Audio Description", not "iOS 17.2 app". */
export function namesRequirement(name) {
    const text = name.replace(/\p{Cf}/gu, "");
    return [...text.matchAll(/\d{1,2}(?:\.\d{1,2})+/g)].some((number) => {
        const after = text.slice(number.index + number[0].length);
        return titleWordsShared(after, `wcag:${number[0]}`) > 0 || titleWordsShared(after, `en:${number[0]}`) > 0;
    });
}
/** The known title of `key` that the row's own words are closest to; the first one when none is closer. */
export function titleNearest(key, said) {
    const titles = TITLES.get(key) ?? [];
    return titles.reduce((best, title) => (best !== undefined && wordsShared(said, best) >= wordsShared(said, title) ? best : title), undefined);
}
/** True when two titles of one clause number are the same requirement under another name: they share half the words of the shorter one. */
const sameRequirement = (one, other) => 2 * wordsShared(one, other) >= Math.min(wordsOf(one).size, wordsOf(other).size);
/**
 * The other edition of EN 301 549 whose clause a row's printed words name, when that clause is
 * another requirement than `edition`'s clause of the same number ("6.2.2.2" is "Programmatically
 * determinable send and receive direction" in V3.2.1 and "Active communicator indication" in
 * V4.1.1). A clause that was only renamed ("Captioning playback", "Subtitle playback") is the same.
 */
export function otherEditionNamed(clause, said, edition) {
    const titleIn = (of) => EN_DATA[of]?.rows.find((row) => row.clause === clause)?.title;
    const own = titleIn(edition);
    if (!own)
        return undefined;
    for (const other of Object.keys(EN_DATA)) {
        const title = other === edition ? undefined : titleIn(other);
        if (title && wordsShared(said, title) > wordsShared(said, own) && !sameRequirement(own, title))
            return { edition: other, title };
    }
    return undefined;
}
/** True when the words after a number are a known title of `key` and nothing more: a row's first line, not a sentence about it. */
export function titleAlone(said, key) {
    const words = [...wordsOf(said.replace(/\baaa\b/gi, " "))];
    return words.length > 0 && (TITLES.get(key) ?? []).some((title) => { const own = wordsOf(title); return words.every((word) => own.has(word)); });
}
/**
 * Why a row's number cannot be trusted, or undefined. A footnote mark after a number reads as one
 * more digit ("1.4.1" and a raised 1 is "1.4.11"), so a number that is another one plus a digit
 * counts only when the row's title is that number's own, or when the row before it in its table is
 * the number just before it ("11.5.2.9" before "11.5.2.10") and its title is not the shorter number's.
 */
export function doubtfulNumber(subject, title, previous) {
    const [number, ...item] = subject.criterion.split(" ");
    const parts = /^((.+)\.\d)(\d)$/.exec(number);
    if (!parts || item.length)
        return undefined;
    const [, shorter, stem] = parts;
    const own = titleWordsShared(title, keyOf(subject));
    const other = titleWordsShared(title, `${subject.kind}:${shorter}`);
    if (own > 0 && own >= other)
        return undefined;
    const oneBefore = `${stem}.${Number(number.slice(stem.length + 1)) - 1}`;
    if (other === 0 && previous?.kind === subject.kind && previous.criterion === oneBefore)
        return undefined;
    const reads = TITLES.has(keyOf(subject))
        ? `its number reads ${number}, but its title is not that ${subject.kind === "wcag" ? "criterion" : "clause"}'s`
        : `its number reads ${number}, which Malimbe has no title for`;
    return `${reads}, and the row before it is not ${oneBefore}. It may be ${shorter} with a footnote mark, so no level was taken.`;
}
/** After a row's number, the start of its title: "1.2.2 Captions", "1.2.2: Captions", "1.2.2 - Captions", "1.2.2. Captions". */
const TITLED = /^(?:\s+|\s*[:.–—-]\s*)(?=[A-Za-z])/;
/** After a row's number, another number: a list or a range ("1.2.1, 1.2.2", "10.1.1.1 through 10.4.1.3"). */
export const GROUPED = /^\s*(?:[,;&+]|and\b|to\b|through\b|thru\b|[–—-])\s*(?:(?:EN\s*301\s*549|WCAG|SC|Clause)\s+)?\d{1,2}(?:\.\d{1,2}){1,6}/i;
const ANY_NUMBER = /\d{1,2}(?:\.\d{1,2}){1,6}/g;
/** After a row's number, a range to a bare digit: "1.3.1-3", "1.2.1/2". */
export const SHORT_RANGE = /^\s*[–—/-]\s*\d/;
/** Between a row's number and its title: the level in brackets ("(A)", "[AA]", "(Level A)"). */
const LEVEL_MARK = /^\s*[([]\s*(?:level\s+)?a{1,3}\s*[)\]]/i;
/** The same, or a footnote mark: "*", or a raised digit set apart from the number ("1.4.1 1 Use of Color"). */
const AFTER_NUMBER = /^(?:\s*[([]\s*(?:level\s+)?a{1,3}\s*[)\]]|\s*[*†‡§]+|\s+\d{1,2}(?=\s+[A-Za-z]))*/i;
/** The title that follows a row's number, or undefined when what follows is not the start of a title. */
export function titleAfter(rest) {
    const text = rest.replace(AFTER_NUMBER, "");
    return TITLED.test(text) ? text.replace(TITLED, "") : undefined;
}
/** One number or a list of them, at the start of a line. */
const NUMBERS = /^\d{1,3}(?:\.\d{1,2})*(?:\s+item\s+[a-z]\))?(?:\s*(?:[,;&+]|and\b|to\b|through\b|thru\b|[–—-])\s*\d{1,3}(?:\.\d{1,2})*)*\s*/i;
/**
 * True for a line that points to a clause of another standard, as a VPAT lists them under a row's
 * title: "9.1.1.1 (Web)", "11.2.2.2.1 and 11.2.2.2.2 (Closed Software)", "10.2.4.1 (Non-web
 * document) – Does not apply", "11.4.1.2.2 (Closed Software) – Not required". The number is
 * followed by a bracket that is not the row's level, and by no title. Any other line that starts
 * with a number may be a row of its own.
 */
export function isReference(line) {
    const numbers = NUMBERS.exec(line);
    if (!numbers)
        return false;
    const rest = line.slice(numbers[0].length);
    if (!rest.startsWith("(") || LEVEL_MARK.test(rest))
        return false;
    const after = rest.replace(/^(?:\([^()]*\)\s*)+/, "");
    // Nothing more, a bracket still open where the line wrapped, or the template's own "– Does not apply" and "– Not required".
    // "– Does Not Support" is a level the row states for that part of the product.
    return after === "" || /^\([^()]*$/.test(after) || /^[–—-]\s*(?:does\b(?!\s+not\s+support)|not\s+required\b)/i.test(after);
}
/** The template's own headings over a row's references to other standards, each on a line of its own. */
const REFERENCE_HEADING = /^(?:also applies to|en\s*301\s*549(?:\s+criteria)?|(?:revised\s+)?section\s*508)\s*:?$/i;
/**
 * True for a cell that begins with a reference to another standard, with or without the template's
 * headings over it ("EN 301 549 Criteria" / "9.1.1.1 (Web)"): the rest of a row, not a row.
 */
export function startsWithReference(cell) {
    const lead = cell.split("\n").map((line) => line.replace(/\s+/g, " ").trim()).find((line) => line && !REFERENCE_HEADING.test(line));
    return lead !== undefined && isReference(lead);
}
/** The WCAG criterion a key is, or restates: EN 301 549's 9.1.4.3, 10.1.4.3 and 11.1.4.3.1 are 1.4.3. */
const wcagOf = (key) => /^wcag:(.+)$/.exec(key)?.[1] ?? /^en:(?:9|10|11)\.([1-4]\.\d\.\d{1,2})(?:\.\d)?$/.exec(key)?.[1];
const restates = (a, b) => wcagOf(a) !== undefined && wcagOf(a) === wcagOf(b);
/** Where a row's own name ends on its line and its references to other standards begin. */
const REFERENCES_START = /\b(?:also applies to|en\s*301\s*549|(?:revised\s+)?section\s*508)\b/i;
/**
 * True when a row's first line names another criterion or clause beside its own: a list or a range,
 * however it is written ("1.2.1 / 1.2.2", "1.3.1-3", "2.1.1 (and 2.1.2, 2.1.4)"). The clause that
 * restates the row's own criterion, and the references after "Also applies to", are not a list.
 */
export function namesOthers(firstLine) {
    const subject = rowSubject(firstLine);
    if (!subject)
        return false;
    if (GROUPED.test(subject.rest) || SHORT_RANGE.test(subject.rest))
        return true;
    const end = REFERENCES_START.exec(subject.rest);
    const own = keyOf(subject);
    return namedIn(end ? subject.rest.slice(0, end.index) : subject.rest).some((key) => key !== own && !restates(key, own));
}
/**
 * Why a row's own words say it is not the criterion or clause its number reads as, or undefined.
 * Where Malimbe knows the number's title, a row with a title of its own has to share a word with
 * it ("2.1.1 Login page" is a feature list, not Keyboard). "4.1" is also a WCAG guideline
 * ("4.1 Compatible"), so a clause of that number counts only under the clause's own title.
 */
export function otherTitle(subject, said) {
    const key = keyOf(subject);
    const what = subject.kind === "wcag" ? "criterion" : "clause";
    const alsoGuideline = subject.kind === "en" && subject.criterion in WCAG_GUIDELINES;
    if (titleWordsShared(said, key) > 0)
        return undefined;
    if (alsoGuideline)
        return `its number reads ${subject.criterion}, which is also a WCAG guideline, and its title is not an EN 301 549 clause's. No level was taken.`;
    const own = wordsOf(said.replace(/\(?\s*level\s+a{1,3}\s*\)?/gi, " "));
    if (!TITLES.has(key) || own.size === 0)
        return undefined;
    const known = subject.kind === "wcag" ? "as Malimbe knows it" : "in the editions of EN 301 549 Malimbe knows";
    return `its number reads ${subject.criterion}, but its title is not that ${what}'s ${known}, so no level was taken.`;
}
/** The criteria and clauses a line names, as keys. */
export const namedIn = (line) => [...new Set((line.match(ANY_NUMBER) ?? []).flatMap((number) => { const subject = rowSubject(number); return subject ? [keyOf(subject)] : []; }))];
/**
 * The later lines of a first cell that may be rows of their own: every line that starts with a
 * criterion or clause number, unless it is a reference to another standard ("9.1.1.1 (Web)", or the
 * number alone of the clause that restates the row's own criterion, or with its bracket on the next line).
 */
export function otherRowsIn(cell) {
    const lines = cell.split("\n").map(oneLine).filter(Boolean);
    const own = rowSubject(lines[0] ?? "");
    return lines.slice(1).flatMap((line, i) => {
        const subject = rowSubject(line);
        if (!subject || (own && keyOf(subject) === keyOf(own)) || isReference(line))
            return [];
        const alone = !subject.rest.trim();
        if (alone && ((own && restates(keyOf(own), keyOf(subject))) || (lines[i + 2] ?? "").startsWith("(")))
            return [];
        return [subject];
    });
}
/** "Web:", "Authoring Tool:": the start of one component's part of a level cell. */
const COMPONENT_LABEL = /^([A-Za-z][A-Za-z /&-]{0,40}):/;
/** A component that is the web, or a kind of it ("Mobile Web"); "Non-web software" is not. */
const ABOUT_WEB = /(?<!non[- ]?)\bweb\b/i;
/** Components that are known not to be the web. Any other label beside "Web" may be one more web part ("Website", "Online"). */
const NOT_WEB = /^(?:electronic\s+doc(?:ument)?s?|(?:non[- ]?web\s+)?(?:software|doc(?:ument)?s?)|closed(?:\s+functionality)?|authoring\s+tools?|(?:product\s+|support\s+)?doc(?:umentation|s)(?:\s*(?:and|&|\/)\s*services)?|support\s+services|hardware|(?:ios|android|mobile|native|desktop|windows|mac\s?os|linux)(?:\s+apps?)?)$/i;
/**
 * One level, or per-component parts ("Web: …", "Software: …") of which only Web's is a web claim.
 * A line with no label of its own continues the part before it: a level wrapped over two lines is
 * read whole, and a level with more words after it ("Supports" / "with exceptions") is no level.
 * Every part has to be a component and its level, one part only may be the web's, and every other
 * part has to be a component known not to be the web: a note under a level ("Note: except …") or a
 * second web part ("Website: …") may take that level back.
 */
export function levelFromCell(cell) {
    const lines = cell.split("\n").map(oneLine).filter(Boolean);
    const whole = normalizeVendorLevel(lines.join(" "));
    if (whole)
        return whole;
    const parts = [];
    for (const line of lines) {
        if (!parts.length || COMPONENT_LABEL.test(line))
            parts.push(line);
        else
            parts[parts.length - 1] += ` ${line}`;
    }
    const read = parts.map((part) => {
        const label = COMPONENT_LABEL.exec(part);
        return label ? { label: label[1].trim(), level: normalizeVendorLevel(part.slice(label[0].length)) } : undefined;
    });
    if (read.some((part) => !part?.level))
        return undefined;
    const web = read.filter((part) => /^web$/i.test(part.label));
    const rest = read.filter((part) => !/^web$/i.test(part.label));
    return web.length === 1 && rest.every((part) => NOT_WEB.test(part.label) && !ABOUT_WEB.test(part.label)) ? web[0].level : undefined;
}
