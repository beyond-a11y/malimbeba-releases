/** When a cell has more than one doubt, the one that comes first here is the one given. */
const DOUBTS = ["turned", "hidden", "struck", "spills"];
/** Rules this close are the same edge, or meet. */
const NEAR = 2;
/** A page with more drawn lines than this, of any length, is a drawing, not a table; its tables are not looked for. */
export const MAX_RULES_PER_PAGE = 4000;
/** A column edge runs down at least this share of its table. */
const COLUMN_COVER = 0.5;
/** A row edge runs across at least this share of its table, and of its first column. */
const ROW_COVER = 0.8;
/** Column lines that run on this far past the first or last row edge hold a row of their own: a line of small text fits. */
const OPEN_ROW = 6;
/** Rules at (nearly) the same position, as one edge. */
function clusters(rules) {
    const sorted = [...rules].sort((a, b) => a.at - b.at);
    const groups = [];
    for (const rule of sorted) {
        const group = groups.at(-1);
        if (group && rule.at - group[group.length - 1].at <= NEAR)
            group.push(rule);
        else
            groups.push([rule]);
    }
    return groups.map((members) => ({ at: members.reduce((sum, m) => sum + m.at, 0) / members.length, members }));
}
/** How much of [low, high] the rules cover between them. */
function covered(rules, low = -Infinity, high = Infinity) {
    const spans = rules.map((r) => [Math.max(r.from, low), Math.min(r.to, high)]).filter(([a, b]) => b > a).sort((a, b) => a[0] - b[0]);
    let total = 0;
    let end = -Infinity;
    for (const [from, to] of spans) {
        if (to > end) {
            total += to - Math.max(from, end);
            end = to;
        }
    }
    return total;
}
const crosses = (h, v) => v.at >= h.from - NEAR && v.at <= h.to + NEAR && h.at >= v.from - NEAR && h.at <= v.to + NEAR;
/** Sets of rules joined by crossing or meeting: each set is one drawn table (or one stray box). */
function connected(horizontal, vertical) {
    const parent = [...horizontal, ...vertical].map((_, i) => i);
    const find = (i) => {
        while (parent[i] !== i) {
            parent[i] = parent[parent[i]];
            i = parent[i];
        }
        return i;
    };
    horizontal.forEach((h, hi) => vertical.forEach((v, vi) => {
        if (crosses(h, v))
            parent[find(hi)] = find(horizontal.length + vi);
    }));
    const sets = new Map();
    const setOf = (i) => {
        const root = find(i);
        if (!sets.has(root))
            sets.set(root, { h: [], v: [] });
        return sets.get(root);
    };
    horizontal.forEach((h, i) => setOf(i).h.push(h));
    vertical.forEach((v, i) => setOf(horizontal.length + i).v.push(v));
    return [...sets.values()];
}
/**
 * The column and row edges of one set of rules, or undefined when it is not a table. Drawn lines
 * are the borders where a table has them; the edges of filled areas count only where it has none,
 * because shading behind each line of a cell has edges that cross the cell.
 */
function gridOf(set, upright) {
    const drawn = { h: set.h.filter((r) => !r.area), v: set.v.filter((r) => !r.area) };
    return edgesOf(drawn, upright) ?? (drawn.h.length < set.h.length || drawn.v.length < set.v.length ? edgesOf(set, upright) : undefined);
}
/** `upright` holds every upright line of the page, those of other sets too. */
function edgesOf(set, upright) {
    if (set.h.length < 2 || set.v.length < 2)
        return undefined;
    const top = Math.min(...set.v.map((r) => r.from));
    const bottom = Math.max(...set.v.map((r) => r.to));
    const edges = clusters(set.v).filter((c) => covered(c.members) >= (bottom - top) * COLUMN_COVER);
    const columns = edges.map((c) => c.at);
    if (columns.length < 3)
        return undefined; // fewer than two columns
    const left = columns[0];
    const right = columns[columns.length - 1];
    // An edge that stops short of the first column divides a merged cell's neighbours, not the rows.
    const rows = clusters(set.h)
        .filter((c) => covered(c.members, left, right) >= (right - left) * ROW_COVER && covered(c.members, left, columns[1]) >= (columns[1] - left) * ROW_COVER)
        .map((c) => c.at);
    if (rows.length < 2)
        return undefined;
    // A row cut by the end of a page has no line under the cut (or over its rest): it ends where its column lines do.
    // Where more column lines follow on the same page, the page does not end there, and nothing says where the row does.
    const outer = [edges[0], edges[edges.length - 1]];
    const start = Math.max(...outer.map((edge) => Math.min(...edge.members.map((r) => r.from))));
    const end = Math.min(...outer.map((edge) => Math.max(...edge.members.map((r) => r.to))));
    const beside = upright.filter((r) => Math.abs(r.at - left) <= NEAR || Math.abs(r.at - right) <= NEAR);
    const linesAbove = beside.some((r) => r.from < Math.min(start, rows[0]) - NEAR);
    const openFoot = end - rows[rows.length - 1] > OPEN_ROW && !beside.some((r) => r.to > end + NEAR);
    if (rows[0] - start > OPEN_ROW && !linesAbove)
        rows.unshift(start);
    if (openFoot)
        rows.push(end);
    const vertical = columns.map(() => []);
    for (const rule of set.v)
        vertical[nearest(columns, rule.at)].push(rule);
    return { columns, rows, vertical, openFoot, linesAbove };
}
/** The index of the edge nearest to `value`; `edges` are in rising order. */
function nearest(edges, value) {
    const after = edges.findIndex((edge) => edge >= value);
    if (after <= 0)
        return after < 0 ? edges.length - 1 : 0;
    return value - edges[after - 1] <= edges[after] - value ? after - 1 : after;
}
/** The index of the last edge at or before `value`, or -1. */
function edgeBefore(edges, value) {
    let index = -1;
    for (let i = 0; i < edges.length && edges[i] <= value; i++)
        index = i;
    return index;
}
/** Baselines this close, or within this share of the text's height, are one line. */
const SAME_LINE = 2;
const SAME_LINE_SHARE = 0.35;
/** Shares of the text's height: a gap wider than a sliver is a space between words; a wider one is the step to the next column. */
const WORD_GAP = 0.15;
const COLUMN_GAP = 1.5;
const sameLine = (a, b) => Math.abs(a.y - b.y) <= Math.max(SAME_LINE, b.height * SAME_LINE_SHARE);
// A superscript is this much smaller than its line at most, and raised by less than this share of the line's height.
const SUPERSCRIPT_SIZE = 0.85;
const SUPERSCRIPT_RISE = 0.6;
/** True when `raised` is superscript text of `line` ("3rd"): it sorts ahead of the line it belongs to. */
function superscriptOf(raised, line) {
    const height = Math.max(...line.map((item) => item.height));
    return raised.every((item) => item.height < height * SUPERSCRIPT_SIZE && line[0].y - item.y < height * SUPERSCRIPT_RISE);
}
/** Items grouped by baseline, top to bottom, with superscripts put into the line they are raised from. */
function lineGroups(items) {
    const lines = [];
    for (const item of [...items].sort((a, b) => a.y - b.y || a.x - b.x)) {
        const line = lines.at(-1);
        if (line && sameLine(line[0], item))
            line.push(item);
        else
            lines.push([item]);
    }
    const merged = [];
    for (const line of lines) {
        const before = merged.at(-1);
        if (before && superscriptOf(before, line))
            merged[merged.length - 1] = [...line, ...before];
        else
            merged.push(line);
    }
    return merged;
}
/** A footnote mark: raised after a number, it would read as one more of its digits ("1.4.1" and a raised 1). */
export const FOOTNOTE_MARK = /^[\d*†‡§]{1,3}$/;
/** A baseline this far above its line's is raised. */
const RAISED = 0.5;
/** The line's items with each raised footnote mark set apart by spaces. */
function withMarksApart(line) {
    const tallest = line.reduce((a, b) => (b.height > a.height ? b : a));
    return line.map((item) => {
        const raised = item.height < tallest.height * SUPERSCRIPT_SIZE && tallest.y - item.y > RAISED;
        return raised && FOOTNOTE_MARK.test(item.text.trim()) ? { ...item, text: ` ${item.text.trim()} ` } : item;
    });
}
/** What a line of text outside every table has where the page steps to its next column. */
export const COLUMN_STEP = "\t";
/** Items as lines of text, top to bottom. `joint` decides what goes between two items on a line. */
function linesOf(items, joint) {
    return lineGroups(items.filter((item) => !item.unplaced)).map((line) => {
        let text = "";
        let end = -Infinity;
        for (const item of withMarksApart(line).sort((a, b) => a.x - b.x)) {
            const spaced = /\s$/.test(text) || /^\s/.test(item.text);
            text += text && !spaced ? joint(item.x - end, item.height) + item.text : item.text;
            end = item.x + item.width;
        }
        return text.replace(/[^\S\t]+/g, " ").replace(/ ?\t[ \t]*/g, COLUMN_STEP).trim();
    }).filter(Boolean);
}
/** Inside a cell: a gap wider than a sliver is a space. */
const wordJoint = (gap, height) => (gap > height * WORD_GAP ? " " : "");
/** Across a page: a word gap is a space; a wider gap is the step to the next column, marked with COLUMN_STEP. */
const columnJoint = (gap, height) => (gap <= height * WORD_GAP ? "" : gap <= height * COLUMN_GAP ? " " : COLUMN_STEP);
/** A cell's lines as one text. A word wrapped after its hyphen ("time-" / "dependent") is put back together. */
const cellText = (lines) => lines.reduce((text, line) => (/[A-Za-z]-$/.test(text) && /^[a-z]/.test(line) ? text + line : text ? `${text}\n${line}` : line), "");
/** Text that ends this share of its height past a border has run across it; less is the slack of a tight cell. */
const SPILL = 0.5;
const drawnAt = (grid, edge, y) => grid.vertical[edge].some((rule) => y >= rule.from - NEAR && y <= rule.to + NEAR);
/**
 * The columns the cell around a piece of text covers: from the nearest column line drawn at its
 * height on its left to the nearest on its right. Where no inner column line is drawn at that
 * height at all, nothing says the text is a merged cell, so it stays in the column it starts in.
 */
function columnsAt(grid, column, y) {
    const last = grid.columns.length - 1;
    const drawn = (edge) => drawnAt(grid, edge, y);
    let from = column;
    while (from > 0 && !drawn(from))
        from--;
    let to = column + 1;
    while (to < last && !drawn(to))
        to++;
    return from === 0 && to === last ? { at: column, span: 1 } : { at: from, span: to - from };
}
/** One row's cells: the text found in it, and an empty cell for each column no text covers. */
function rowCells(found, columnCount) {
    const cells = found.map(({ at, span, items, unsure }) => ({ text: cellText(linesOf(items, wordJoint)), at, span, ...(unsure ? { unsure } : {}) }));
    for (let column = 0; column < columnCount; column++) {
        if (!cells.some((cell) => cell.at <= column && column < cell.at + cell.span))
            cells.push({ text: "", at: column, span: 1 });
    }
    return cells.sort((a, b) => a.at - b.at || b.span - a.span);
}
/**
 * A strike runs between these shares of the text's size above its baseline. Lower is an underline or
 * a rule on the baseline; higher is an overline, or a border against the tops of the capitals.
 * (A browser prints a strike at 0.34, a "strikethrough" comment sits near 0.4.)
 */
const STRIKE_LOW = 0.15;
const STRIKE_HIGH = 0.55;
/** A strike crosses at least this share of the text's size along the line: about half a letter. */
const STRIKE_REACH = 0.25;
/** How far a slanted stroke runs along the line inside a box (none: 0). */
function reachInside(slant, left, right, top, bottom) {
    const [dx, dy] = [slant.x2 - slant.x1, slant.y2 - slant.y1];
    // The shares of the stroke, from 0 to 1, at which it is between the box's sides, and between its top and bottom.
    const shares = (start, step, low, high) => (step === 0 ? (start >= low && start <= high ? [0, 1] : [1, 0]) : [Math.min((low - start) / step, (high - start) / step), Math.max((low - start) / step, (high - start) / step)]);
    const [x0, x1] = shares(slant.x1, dx, left, right);
    const [y0, y1] = shares(slant.y1, dy, top, bottom);
    return Math.max(0, Math.min(1, x1, y1) - Math.max(0, x0, y0)) * Math.abs(dx);
}
/** True when a drawn line runs through the middle of a piece of text: a line, or a bar as thin as one, whatever drew it. */
function isStruck(item, lines) {
    const low = item.y - item.height * STRIKE_LOW;
    const high = item.y - item.height * STRIKE_HIGH;
    const reach = item.height * STRIKE_REACH;
    const [left, right] = [item.x, item.x + item.width];
    return lines.level.some((rule) => rule.at <= low && rule.at >= high && Math.min(rule.to, right) - Math.max(rule.from, left) >= reach)
        || lines.slanted.some((slant) => reachInside(slant, left, right, high, low) >= reach);
}
function tableOf(grid, page) {
    const columnCount = grid.columns.length - 1;
    const found = grid.rows.slice(0, -1).map(() => new Map());
    // The edge of a filled area is not a line through the text on it.
    const lines = { level: page.horizontal.filter((rule) => !rule.area), slanted: page.slanted };
    for (const item of page.items) {
        const middle = item.y - item.height / 2;
        const column = edgeBefore(grid.columns, item.x + 1);
        const row = edgeBefore(grid.rows, middle);
        if (column < 0 || column >= columnCount || row < 0 || row >= found.length)
            continue;
        const { at, span } = columnsAt(grid, column, middle);
        const cell = found[row].get(`${at}:${span}`) ?? { at, span, items: [] };
        found[row].set(`${at}:${span}`, cell);
        cell.items.push(item);
        // Past a border that is drawn at this height: the words beyond it are another cell's.
        const spills = drawnAt(grid, at + span, middle) && item.x + item.width > grid.columns[at + span] + item.height * SPILL;
        const doubt = item.unplaced ? "turned" : item.hidden ? "hidden" : isStruck(item, lines) ? "struck" : spills ? "spills" : undefined;
        if (doubt && (!cell.unsure || DOUBTS.indexOf(doubt) < DOUBTS.indexOf(cell.unsure)))
            cell.unsure = doubt;
    }
    const all = found.map((cells) => rowCells([...cells.values()], columnCount));
    const holdsText = (cells) => cells.some((cell) => cell.text || cell.unsure);
    return {
        page: page.number, columns: grid.columns, rows: all.filter(holdsText),
        ...(grid.openFoot && holdsText(all[all.length - 1]) ? { openFoot: true } : {}),
        ...(grid.linesAbove ? { linesAbove: true } : {}),
    };
}
const inside = (grid, item) => {
    const middle = item.y - item.height / 2;
    return item.x + 1 >= grid.columns[0] && item.x + 1 < grid.columns[grid.columns.length - 1]
        && middle >= grid.rows[0] && middle < grid.rows[grid.rows.length - 1];
};
/** The pages' ruled tables, and the lines of text that are in none of them. */
export function readPdfTables(pages) {
    const reading = { tables: [], outside: [] };
    for (const page of pages) {
        const crowded = page.horizontal.length + page.vertical.length > MAX_RULES_PER_PAGE;
        // A table's borders are the lines long enough to be one.
        const borders = (rules) => rules.filter((rule) => !rule.short);
        const grids = crowded ? [] : connected(borders(page.horizontal), borders(page.vertical)).flatMap((set) => gridOf(set, page.vertical) ?? []).sort((a, b) => a.rows[0] - b.rows[0]);
        reading.tables.push(...grids.map((grid) => tableOf(grid, page)).filter((table) => table.rows.length > 0));
        reading.outside.push(...linesOf(page.items.filter((item) => !grids.some((grid) => inside(grid, item))), columnJoint));
    }
    return reading;
}
