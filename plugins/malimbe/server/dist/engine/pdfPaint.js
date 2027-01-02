/** A drawn box this thin is a rule, not an area. */
const RULE_THICKNESS = 3;
/** A rule shorter than this is no table's border; it is kept as `short`. */
const MIN_RULE_LENGTH = 6;
const ON_BOX = 0.6;
const MIN_RECTANGLE_CORNERS = 3;
/** A filled box this much of the page each way is the page's own background. */
const PAGE_BACKGROUND = 0.9;
/** pdf.js path data: 0 moveTo x y, 1 lineTo x y, 3 closePath; anything else is a curve. */
const MOVE_TO = 0;
const LINE_TO = 1;
// PDF.js does not publish these numbers, and they are not the same in every version (close is 4 from
// PDF.js 6 on). They belong to the exact unpdf version in package.json; the bordered-table tests fail
// if a new version numbers them differently.
const CLOSE_PATH = 3;
/** Text rendering modes: 0 fills the letters, 1 outlines them, 2 does both, 3 paints nothing; 4 to 7 are the same four and also clip to the letters. */
const TEXT_FILLED = 0;
const TEXT_OUTLINED = 1;
const TEXT_CLIPS = 4;
/** The modes that paint nothing: invisible text, and letters that only cut the clip. */
const TEXT_UNPAINTED = new Set([3, 7]);
export const multiply = (m, n) => [
    m[0] * n[0] + m[2] * n[1], m[1] * n[0] + m[3] * n[1],
    m[0] * n[2] + m[2] * n[3], m[1] * n[2] + m[3] * n[3],
    m[0] * n[4] + m[2] * n[5] + m[4], m[1] * n[4] + m[3] * n[5] + m[5],
];
const apply = (m, x, y) => [m[0] * x + m[2] * y + m[4], m[1] * x + m[3] * y + m[5]];
/** NFKD, and no white space or invisible format marks: the same whichever way PDF.js split or spaced the text. */
export const squash = (text) => text.normalize("NFKD").replace(/[\s\p{Z}\p{Cf}]+/gu, "");
export const overlaps = (a, b) => a.left < b.right && b.left < a.right && a.top < b.bottom && b.top < a.bottom;
/** The part of `a` inside `b`; a box with no width or height when there is none. */
function intersect(a, b) {
    const left = Math.max(a.left, b.left);
    const top = Math.max(a.top, b.top);
    return { left, top, right: Math.max(left, Math.min(a.right, b.right)), bottom: Math.max(top, Math.min(a.bottom, b.bottom)) };
}
const isEmpty = (box) => box.right <= box.left || box.bottom <= box.top;
/** The corner points of each sub-path, or none when the path has a curve. */
function subpaths(data) {
    const paths = [];
    let points = [];
    const end = () => {
        if (points.length > 1)
            paths.push(points);
        points = [];
    };
    for (let i = 0; i < data.length;) {
        const op = data[i];
        if (op === MOVE_TO)
            end();
        if (op === MOVE_TO || op === LINE_TO) {
            points.push([data[i + 1], data[i + 2]]);
            i += 3;
        }
        else if (op === CLOSE_PATH) {
            i += 1;
        }
        else {
            return [];
        }
    }
    end();
    return paths;
}
function shapeOf(points, matrix) {
    const moved = points.map(([x, y]) => apply(matrix, x, y));
    const xs = moved.map((p) => p[0]);
    const ys = moved.map((p) => p[1]);
    const box = { left: Math.min(...xs), top: Math.min(...ys), right: Math.max(...xs), bottom: Math.max(...ys) };
    const near = (a, b) => Math.abs(a - b) < ON_BOX;
    const upright = moved.every(([x, y]) => (near(x, box.left) || near(x, box.right)) && (near(y, box.top) || near(y, box.bottom)));
    // A slanted stroke has its two ends on opposite corners of its box; a rectangle reaches at least three.
    const corners = new Set(moved.map(([x, y]) => `${near(x, box.left)}:${near(y, box.top)}`)).size;
    return { points: moved, box, upright, corners, width: box.right - box.left, height: box.bottom - box.top };
}
/** The box of a path from the bounds PDF.js gives with it (left, top, right, bottom in the path's own units). */
function boundsShape(bounds, matrix) {
    const [left, top, right, bottom] = Array.from(bounds);
    return shapeOf([[left, top], [right, top], [right, bottom], [left, bottom]], matrix);
}
const isThin = (shape) => shape.upright && (shape.height <= RULE_THICKNESS || shape.width <= RULE_THICKNESS);
const isRectangle = (shape) => shape.upright && shape.corners === 4;
const NO_RULES = { horizontal: [], vertical: [] };
/**
 * A sub-path's rules: itself when it is a thin line, its four edges when it is a rectangle.
 * A rectangle that is only filled gives `area` edges: it may be shading behind text.
 */
function rulesOf(shape, page, stroked) {
    const { box: { left, top, right, bottom }, width, height } = shape;
    if (!shape.upright)
        return NO_RULES;
    if (width >= page.width * PAGE_BACKGROUND && height >= page.height * PAGE_BACKGROUND)
        return NO_RULES;
    const level = (short) => ({ horizontal: [{ at: (top + bottom) / 2, from: left, to: right, ...(short ? { short: true } : {}) }], vertical: [] });
    const plumb = (short) => ({ horizontal: [], vertical: [{ at: (left + right) / 2, from: top, to: bottom, ...(short ? { short: true } : {}) }] });
    if (height <= RULE_THICKNESS && width >= MIN_RULE_LENGTH)
        return level(false);
    if (width <= RULE_THICKNESS && height >= MIN_RULE_LENGTH)
        return plumb(false);
    if (isThin(shape))
        return Math.max(width, height) <= 0 ? NO_RULES : width >= height ? level(true) : plumb(true);
    if (shape.corners < MIN_RECTANGLE_CORNERS)
        return NO_RULES;
    const area = stroked ? {} : { area: true };
    return {
        horizontal: [{ at: top, from: left, to: right, ...area }, { at: bottom, from: left, to: right, ...area }],
        vertical: [{ at: left, from: top, to: bottom, ...area }, { at: right, from: top, to: bottom, ...area }],
    };
}
const startState = (matrix, clip) => ({ matrix, fill: [0, 0, 0], stroke: [0, 0, 0], alpha: 1, veil: 1, blended: false, masked: false, mixed: false, textMode: TEXT_FILLED, font: undefined, clip, clipExact: true });
const isPlain = (state) => !state.blended && !state.masked && !state.mixed;
const isOpaque = (state) => state.alpha === 1 && state.veil === 1 && isPlain(state);
function startWalk(ops, base, page, facts) {
    const stroking = new Set([ops.stroke, ops.closeStroke, ops.fillStroke, ops.eoFillStroke, ops.closeFillStroke, ops.closeEOFillStroke]);
    return {
        ops, page, base, facts, saved: [], clipNext: false, masks: 0, notes: 0, marks: [],
        state: startState(base, { left: 0, top: 0, right: page.width, bottom: page.height }),
        out: { horizontal: [], vertical: [], slanted: [], paints: [], runs: [] },
        stroking,
        filling: new Set([ops.fill, ops.eoFill, ops.fillStroke, ops.eoFillStroke, ops.closeFillStroke, ops.closeEOFillStroke]),
        images: new Set([ops.paintImageXObject, ops.paintInlineImageXObject, ops.paintImageMaskXObject]),
        floods: new Set([ops.shadingFill, ops.rawFillPath, ops.paintXObject, ops.paintImageMaskXObjectGroup, ops.paintInlineImageXObjectGroup,
            ops.paintImageXObjectRepeat, ops.paintImageMaskXObjectRepeat, ops.paintSolidColorImageMask]),
        unknownFills: new Set([ops.setFillColorN, ops.setFillTransparent, ops.setFillColor, ops.setFillGray, ops.setFillCMYKColor]),
        unknownStrokes: new Set([ops.setStrokeColorN, ops.setStrokeTransparent, ops.setStrokeColor, ops.setStrokeGray, ops.setStrokeCMYKColor]),
    };
}
/** True when what is drawn now is not painted on the page: a soft mask's own drawing, or a layer that is switched off. */
const isUnpainted = (walk) => walk.masks > 0 || walk.marks.includes(true);
const isNumbers = (value) => Array.isArray(value) || ArrayBuffer.isView(value);
/** "#rrggbb", the only form this PDF.js version gives a plain fill colour in. */
function rgbOf(value) {
    const hex = typeof value === "string" ? /^#([0-9a-f]{2})([0-9a-f]{2})([0-9a-f]{2})$/i.exec(value) : null;
    return hex ? [parseInt(hex[1], 16), parseInt(hex[2], 16), parseInt(hex[3], 16)] : undefined;
}
/** Narrows the clip to a shape: exactly, when both are upright rectangles. */
function clipTo(state, shape) {
    if (!shape) {
        state.clipExact = false;
        return;
    }
    state.clip = intersect(state.clip, shape.box);
    state.clipExact &&= isRectangle(shape);
}
const enter = (walk) => {
    walk.saved.push(walk.state);
    walk.state = { ...walk.state };
};
const leave = (walk) => {
    walk.state = walk.saved.pop() ?? walk.state;
};
/** A form: its own transform, and its box as a clip. */
function enterForm(walk, matrix, bounds) {
    enter(walk);
    if (isNumbers(matrix))
        walk.state.matrix = multiply(walk.state.matrix, Array.from(matrix));
    if (isNumbers(bounds))
        clipTo(walk.state, boundsShape(bounds, walk.state.matrix));
}
/** A group is painted as one piece, with the opacity and blend mode in force where it starts. */
function enterGroup(walk, group) {
    enter(walk);
    const { state } = walk;
    state.veil *= state.alpha;
    state.mixed = !isPlain(state);
    Object.assign(state, { alpha: 1, blended: false, masked: false });
    if (group?.smask)
        walk.masks += 1;
    if (isNumbers(group?.bbox))
        clipTo(state, boundsShape(group.bbox, isNumbers(group.matrix) ? multiply(state.matrix, Array.from(group.matrix)) : state.matrix));
}
/** An annotation starts from the page's own state, moved to its rectangle. */
function enterAnnotation(walk, args) {
    const [, rect, transform, matrix] = args;
    walk.saved.push(walk.state);
    walk.notes += 1;
    walk.state = startState(walk.base, { left: 0, top: 0, right: walk.page.width, bottom: walk.page.height });
    if (isNumbers(rect))
        clipTo(walk.state, boundsShape(rect, walk.base));
    for (const step of [transform, matrix])
        if (isNumbers(step))
            walk.state.matrix = multiply(walk.state.matrix, Array.from(step));
}
function setGraphics(state, entries) {
    for (const [key, value] of Array.isArray(entries) ? entries : []) {
        if (key === "ca" && typeof value === "number")
            state.alpha = value;
        if (key === "BM")
            state.blended = value !== "source-over";
        if (key === "SMask")
            state.masked = value !== false;
    }
}
/** One sub-path that is painted: its rules, and the area it paints when it is more than a line or an outline. */
function paintShape(walk, shape, op, order) {
    const { state, out } = walk;
    const stroked = walk.stroking.has(op);
    const filled = walk.filling.has(op);
    const rules = rulesOf(shape, walk.page, stroked);
    out.horizontal.push(...rules.horizontal);
    out.vertical.push(...rules.vertical);
    if (stroked && !filled && shape.points.length === 2 && !isThin(shape)) {
        const [[x1, y1], [x2, y2]] = shape.points;
        out.slanted.push({ x1, y1, x2, y2 });
    }
    if (isThin(shape) || (!filled && shape.upright))
        return;
    const box = intersect(shape.box, state.clip);
    if (isEmpty(box))
        return;
    const solid = filled && isRectangle(shape) && state.clipExact && isOpaque(state) ? state.fill : undefined;
    out.paints.push({ order, box, ...(solid ? { solid } : {}) });
}
/** Something painted whose shape is not known: all that is known is the box it stays in. */
function paintUnknown(walk, shape, order) {
    const box = shape ? intersect(shape.box, walk.state.clip) : walk.state.clip;
    if (!isEmpty(box))
        walk.out.paints.push({ order, box });
}
function onPath(walk, args, order) {
    const [op, parts, bounds] = args;
    const paths = parts?.[0] ? subpaths(parts[0]) : [];
    const shapes = paths.map((points) => shapeOf(points, walk.state.matrix));
    const whole = isNumbers(bounds) ? boundsShape(bounds, walk.state.matrix) : undefined;
    if (!isUnpainted(walk) && (walk.stroking.has(op) || walk.filling.has(op))) {
        if (shapes.length)
            for (const shape of shapes)
                paintShape(walk, shape, op, order);
        else
            paintUnknown(walk, whole, order);
    }
    if (walk.clipNext)
        clipTo(walk.state, shapes.length === 1 ? shapes[0] : whole ? { ...whole, corners: 0 } : undefined);
    walk.clipNext = false;
}
/**
 * The one colour the letters are painted in, by the text mode: the fill colour when they are
 * filled, the line colour when they are outlined, and either when both are the same. Not known for
 * letters filled in one colour and outlined in another.
 */
function inkOf(state) {
    const mode = state.textMode >= TEXT_CLIPS ? state.textMode - TEXT_CLIPS : state.textMode;
    if (mode === TEXT_FILLED)
        return state.fill;
    if (mode === TEXT_OUTLINED)
        return state.stroke;
    return state.fill && state.stroke && state.fill.every((part, i) => part === state.stroke[i]) ? state.fill : undefined;
}
function onText(walk, glyphs, order) {
    if (walk.masks || walk.notes || !Array.isArray(glyphs))
        return;
    const chars = squash(glyphs.map((glyph) => (typeof glyph === "object" && glyph ? String(glyph.unicode ?? "") : "")).join(""));
    if (!chars)
        return;
    const { state } = walk;
    const colour = isPlain(state) && !walk.facts.drawnFont(state.font) ? inkOf(state) : undefined;
    const alpha = TEXT_UNPAINTED.has(state.textMode) || isUnpainted(walk) ? 0 : state.alpha * state.veil;
    walk.out.runs.push({ order, chars, alpha, clip: state.clip, ...(colour ? { colour } : {}) });
}
/** The steps that change where later steps paint. True when `fn` was one of them. */
function onPlacing(walk, fn, args) {
    const { ops, state } = walk;
    if (fn === ops.save)
        enter(walk);
    else if (fn === ops.restore || fn === ops.paintFormXObjectEnd)
        leave(walk);
    else if (fn === ops.transform)
        state.matrix = args.length >= 6 ? multiply(state.matrix, args) : state.matrix;
    else if (fn === ops.paintFormXObjectBegin)
        enterForm(walk, args[0], args[1]);
    else if (fn === ops.beginGroup)
        enterGroup(walk, args[0]);
    else if (fn === ops.endGroup) {
        if (args[0]?.smask)
            walk.masks -= 1;
        leave(walk);
    }
    else if (fn === ops.beginAnnotation)
        enterAnnotation(walk, args);
    else if (fn === ops.endAnnotation) {
        walk.notes -= 1;
        leave(walk);
    }
    else if (fn === ops.clip || fn === ops.eoClip)
        walk.clipNext = true;
    else if (fn === ops.beginMarkedContent)
        walk.marks.push(false);
    else if (fn === ops.beginMarkedContentProps)
        walk.marks.push(args[0] === "OC" && !walk.facts.layerShown(args[1]));
    else if (fn === ops.endMarkedContent)
        walk.marks.pop();
    else
        return false;
    return true;
}
function step(walk, fn, args, order) {
    const { ops, state } = walk;
    if (onPlacing(walk, fn, args))
        return;
    if (fn === ops.constructPath)
        onPath(walk, args, order);
    else if (fn === ops.showText)
        onText(walk, args[0], order);
    else if (fn === ops.setFillRGBColor)
        state.fill = rgbOf(args[0]);
    else if (walk.unknownFills.has(fn))
        state.fill = undefined;
    else if (fn === ops.setStrokeRGBColor)
        state.stroke = rgbOf(args[0]);
    else if (walk.unknownStrokes.has(fn))
        state.stroke = undefined;
    else if (fn === ops.setGState)
        setGraphics(state, args[0]);
    else if (fn === ops.setFont)
        state.font = typeof args[0] === "string" ? args[0] : undefined;
    else if (fn === ops.setTextRenderingMode) {
        state.textMode = Number(args[0]);
        // Letters used as a clip: the clip is then smaller than its box, by a shape that is not followed here.
        if (state.textMode >= TEXT_CLIPS)
            state.clipExact = false;
    }
    else if (walk.images.has(fn) && !isUnpainted(walk))
        paintUnknown(walk, shapeOf([[0, 0], [1, 0], [1, 1], [0, 1]], state.matrix), order);
    else if (walk.floods.has(fn) && !isUnpainted(walk))
        paintUnknown(walk, undefined, order);
    else if (walk.clipNext && (fn === ops.endPath || walk.stroking.has(fn) || walk.filling.has(fn))) {
        // A clip with no path of its own: what it leaves is not known.
        clipTo(state, undefined);
        walk.clipNext = false;
    }
}
/** Everything the page paints, with each path's and each run's own transform, colour and clip applied. */
export function readPaint(list, ops, base, page, facts) {
    const walk = startWalk(ops, base, page, facts);
    for (let order = 0; order < list.fnArray.length; order++) {
        step(walk, list.fnArray[order], list.argsArray[order] ?? [], order);
    }
    return walk.out;
}
