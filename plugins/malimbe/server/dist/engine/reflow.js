import { withTimeout } from "./timeout.js";
import { FINDINGS_FN, WALK_FN } from "./inpage.js";
/**
 * WCAG 1.4.10 Reflow. Content that scrolls vertically must fit 320 CSS px
 * wide (a 1280 px window at 400% zoom) without scrolling sideways; content
 * that scrolls horizontally (vertical writing, a sideways-scrolling page)
 * must fit 256 CSS px tall without scrolling up and down.
 */
/** 320 CSS px wide: a 1280 px window at 400% zoom. */
const REFLOW_VIEWPORT_VERTICAL = { width: 320, height: 640 };
/** 256 CSS px tall: a 1024 px tall window at 400% zoom, for content that scrolls horizontally. */
const REFLOW_VIEWPORT_HORIZONTAL = { width: 1280, height: 256 };
/** Time for responsive scripts (resize listeners, ResizeObserver) to relayout. */
const REFLOW_SETTLE_MS = 500;
/** Reflow findings reported per page; the rest are summarised in the last one. */
const REFLOW_MAX_FINDINGS = 10;
/** Sideways-scrolling regions listed for review per page. */
const REGION_MAX_REVIEWS = 5;
const OP_TIMEOUT_MS = 15_000;
/**
 * True when the page itself is laid out to scroll horizontally: vertical
 * writing on the root, body or main, or a page that scrolls sideways but
 * not up and down at the normal 1280 x 900 window.
 */
const HORIZONTAL_PAGE = `(() => {
  const de = document.documentElement, b = document.body;
  const vertical = [de, b, document.querySelector('main')].some(n => n && /^vertical|^sideways/.test(getComputedStyle(n).writingMode));
  const sw = Math.max(de.scrollWidth, b ? b.scrollWidth : 0), sh = Math.max(de.scrollHeight, b ? b.scrollHeight : 0);
  const clipsX = [de, b].some(n => n && ['hidden', 'clip'].includes(getComputedStyle(n).overflowX));
  return vertical || (!clipsX && sw > de.clientWidth + 1 && sh <= de.clientHeight + 1);
})()`;
/**
 * In-page check, run after the viewport is narrowed (axis "x", 320 px wide)
 * or shortened (axis "y", 256 px tall). Reports the outermost elements that
 * reach past the viewport on that axis: the page then scrolls on the second
 * axis or (with overflow hidden) cuts them off. Not reported: content WCAG
 * exempts as needing two-dimensional layout (tables, images, video, canvas,
 * SVG, frames, grid/application roles); content inside a container that
 * clips it on purpose (a carousel track); and on a page that cannot scroll
 * on that axis, content entirely past the edge (a closed off-canvas panel).
 * Fixed-position content never scrolls, so a fixed panel parked past the
 * edge is skipped too. Also lists regions that scroll sideways on their
 * own, for a person to check.
 */
const REFLOW_FN = `(axis) => {
  ${FINDINGS_FN}
  ${WALK_FN}
  window.scrollTo(0, 0);
  const X = axis === 'x';
  const de = document.documentElement, body = document.body;
  const vp = X ? de.clientWidth : de.clientHeight;
  const size = Math.max(X ? de.scrollWidth : de.scrollHeight, body ? (X ? body.scrollWidth : body.scrollHeight) : 0);
  const overflowOf = (n) => { const c = getComputedStyle(n); return X ? c.overflowX : c.overflowY; };
  // Overflow hidden on html or body (body's propagates to the viewport)
  // means the page cannot scroll on that axis, whatever its size says.
  const clips = (n) => !!n && ['hidden', 'clip'].includes(overflowOf(n));
  const pageScrolls = size > vp + 1 && !clips(de) && !clips(body);
  const inFixed = (el) => { for (let n = el; n; n = parentOf(n)) if (getComputedStyle(n).position === 'fixed') return true; return false; };
  const EXEMPT = 'table,img,picture,video,canvas,svg,iframe,object,embed,map,math,[role="img"],[role="application"],[role="grid"],[role="treegrid"],[role="table"]';
  const exempt = (el) => { for (let n = el; n; n = parentOf(n)) if (n.matches && n.matches(EXEMPT)) return true; return false; };
  const clippedInside = (el) => {
    for (let n = parentOf(el); n && n !== body && n !== de; n = parentOf(n)) if (overflowOf(n) !== 'visible') return true;
    return false;
  };
  const over = new Set();
  for (const el of all) {
    if (el === body || el === de) continue;
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility !== 'visible' || cs.opacity === '0') continue;
    const r = el.getBoundingClientRect();
    const far = X ? r.right : r.bottom, near = X ? r.left : r.top;
    if (!(r.width > 0 && r.height > 0) || far <= vp + 1) continue;
    if (near >= vp && (!pageScrolls || inFixed(el))) continue;
    if (exempt(el) || clippedInside(el)) continue;
    over.add(el);
  }
  const outermost = [...over].filter((el) => { for (let n = parentOf(el); n; n = parentOf(n)) if (over.has(n)) return false; return true; });
  const shown = outermost.slice(0, ${REFLOW_MAX_FINDINGS});
  const where = X ? 'At 320 CSS px wide (a 1280 px window at 400% zoom)' : 'At 256 CSS px tall (400% zoom), on this page laid out to scroll horizontally,';
  shown.forEach((el, i) => {
    const r = el.getBoundingClientRect();
    const reach = Math.round(X ? r.right : r.bottom);
    const more = i === shown.length - 1 && outermost.length > shown.length ? ' ' + (outermost.length - shown.length) + ' more element(s) also extend past the edge.' : '';
    add(pageScrolls ? 'serious' : 'moderate', 'reflow', X ? 'Content must reflow at 320 CSS px wide' : 'Content must reflow at 256 CSS px tall', '1.4.10', el,
      where + ' this element reaches ' + reach + ' px, ' + (pageScrolls
        ? 'so the page also scrolls ' + (X ? 'sideways (' : 'up and down (') + size + ' px) to read it.'
        : 'and the page hides that overflow, so everything past ' + vp + ' px is cut off.') + more,
      X ? 'Let it shrink and wrap: avoid fixed widths and min-widths wider than the viewport (use max-width:100%, flexible units, wrapping flex or grid). Two-dimensional content such as data tables may scroll inside its own container instead.'
        : 'Let it reflow along the line: avoid fixed heights taller than the viewport, and let columns wrap. Two-dimensional content such as data tables may scroll inside its own container instead.');
  });
  // Regions that scroll sideways on their own (a carousel track, a strip of
  // cards, a code block). Allowed for two-dimensional content, but a person
  // has to judge whether reading it needs scrolling in two directions.
  const regions = [];
  if (X) {
    for (const el of all) {
      if (exempt(el) || el.closest && el.closest('pre,code')) continue;
      const ox = getComputedStyle(el).overflowX;
      if (!(ox === 'auto' || ox === 'scroll') || el.scrollWidth <= el.clientWidth + 1 || el.clientHeight === 0) continue;
      // A wrapper scrolling a data table, image or the like is the exempt case.
      if (Array.from(el.querySelectorAll(EXEMPT)).some(c => c.getBoundingClientRect().width > el.clientWidth)) continue;
      regions.push(el);
    }
    const outer = regions.filter((el) => { for (let n = parentOf(el); n; n = parentOf(n)) if (regions.includes(n)) return false; return true; });
    outer.slice(0, ${REGION_MAX_REVIEWS}).forEach((el, i) => addReview('reflow-scroll-region', '1.4.10', 'Region scrolls sideways at 320 CSS px', el,
      'At 320 CSS px wide this region (' + el.clientWidth + ' px) scrolls sideways to show ' + el.scrollWidth + ' px of content.' +
        (i === Math.min(outer.length, ${REGION_MAX_REVIEWS}) - 1 && outer.length > ${REGION_MAX_REVIEWS} ? ' ' + (outer.length - ${REGION_MAX_REVIEWS}) + ' more region(s) do the same.' : ''),
      'Check whether the content needs two-dimensional layout to be understood (a data table, a map, a diagram). If it does not (a row of cards, a line of text), it fails 1.4.10: it should wrap instead.'));
  }
  return { findings, reviews };
}`;
async function runAxis(page, axis) {
    await page.setViewportSize(axis === "x" ? REFLOW_VIEWPORT_VERTICAL : REFLOW_VIEWPORT_HORIZONTAL);
    await page.waitForTimeout(REFLOW_SETTLE_MS);
    return (await withTimeout(page.evaluate(`(${REFLOW_FN})(${JSON.stringify(axis)})`), OP_TIMEOUT_MS, "reflow check"));
}
/**
 * Run the reflow check for the way the page scrolls. Changes the viewport,
 * so it runs after every other rendered check.
 */
export async function runReflow(page) {
    const horizontalPage = (await withTimeout(page.evaluate(HORIZONTAL_PAGE), OP_TIMEOUT_MS, "page direction"));
    const out = await runAxis(page, horizontalPage ? "y" : "x");
    return { ...out, horizontalPage };
}
