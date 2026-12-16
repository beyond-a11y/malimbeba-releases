import { withTimeout } from "./timeout.js";
const OP_TIMEOUT_MS = 15_000;
/**
 * Scroll a marked element into view and return the screenshot area round
 * it (margin px either side; marginY overrides the vertical margin), or null
 * when it is gone, has no size, or is covered by another layer (a banner,
 * an overlay): a screenshot would then show the cover, not the element.
 * Focus is moved off whatever had it, so the element shows its resting state.
 */
const CLIP_SCRIPT = `(a) => {
  const list = (window.__a11yMarks || {})[a.kind] || [];
  const el = list[a.index];
  if (!el || !el.isConnected) return null;
  let act = document.activeElement;
  while (act && act.shadowRoot && act.shadowRoot.activeElement) act = act.shadowRoot.activeElement;
  if (a.blur && act && act.blur) act.blur();
  el.scrollIntoView({ block: 'center', inline: 'center' });
  const r = el.getBoundingClientRect();
  if (!(r.width > 0 && r.height > 0)) return null;
  const cx = r.left + r.width / 2, cy = r.top + r.height / 2;
  let hit = document.elementFromPoint(cx, cy);
  while (hit && hit.shadowRoot) { const inner = hit.shadowRoot.elementFromPoint(cx, cy); if (!inner || inner === hit) break; hit = inner; }
  const inside = (n) => { for (let p = n; p; p = p.parentElement || (p.getRootNode && p.getRootNode().host)) if (p === el) return true; return false; };
  const label = el.labels && el.labels[0];
  if (!hit || !(inside(hit) || (label && label.contains(hit)) || (hit.contains && hit.contains(el)))) return null;
  const mx = a.margin, my = a.marginY === undefined ? a.margin : a.marginY;
  const x = Math.max(0, Math.floor(r.left - mx)), y = Math.max(0, Math.floor(r.top - my));
  const w = Math.min(innerWidth - x, Math.ceil(r.width + 2 * mx)), h = Math.min(innerHeight - y, Math.ceil(r.height + 2 * my));
  // Text boxes inside the element, relative to the clip, so a comparison
  // can leave out the words (two tabs differ by their labels, not their state).
  const text = [];
  const tw = document.createTreeWalker(el, NodeFilter.SHOW_TEXT);
  let t;
  while ((t = tw.nextNode()) && text.length < 40) {
    if (!t.textContent.trim()) continue;
    const rg = document.createRange(); rg.selectNodeContents(t);
    for (const b of Array.from(rg.getClientRects())) text.push({ x: b.left - x, y: b.top - y, w: b.width, h: b.height });
  }
  return w > 0 && h > 0 ? { clip: { x, y, width: w, height: h }, text } : null;
}`;
export async function clipForMark(page, kind, index, margin, opts = {}) {
    const arg = JSON.stringify({ kind, index, margin, marginY: opts.marginY, blur: opts.blur ?? true });
    return (await withTimeout(page.evaluate(`(${CLIP_SCRIPT})(${arg})`), OP_TIMEOUT_MS, "clip"));
}
export async function shot(page, clip) {
    const buf = await withTimeout(page.screenshot({ clip }), OP_TIMEOUT_MS, "screenshot");
    return `data:image/png;base64,${buf.toString("base64")}`;
}
/** Shared in-page image loading and luminance, for the scripts below. */
const IMG_FN = `
  const load = (src) => new Promise((res, rej) => { const i = new Image(); i.onload = () => res(i); i.onerror = rej; i.src = src; });
  const pixels = (img, w, h) => { const c = document.createElement('canvas'); c.width = w; c.height = h; const x = c.getContext('2d'); x.drawImage(img, 0, 0); return x.getImageData(0, 0, w, h).data; };
  const L = (r, g, b) => { const f = [r, g, b].map(v => { v /= 255; return v <= 0.03928 ? v / 12.92 : Math.pow((v + 0.055) / 1.055, 2.4); }); return 0.2126 * f[0] + 0.7152 * f[1] + 0.0722 * f[2]; };
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  const masked = (mask, x, y) => mask.some(m => x >= m.x - 1 && x <= m.x + m.w + 1 && y >= m.y - 1 && y <= m.y + m.h + 1);`;
/**
 * Compare two screenshots (data URLs) pixel by pixel, top-left aligned,
 * over the area both cover. Pixels inside any mask box are left out.
 * Returns how many pixels differ at all and how many by 3:1 or more.
 */
const PIXEL_CHANGE_SCRIPT = `async (a) => {
  ${IMG_FN}
  const [ia, ib] = await Promise.all([load(a.shots[0]), load(a.shots[1])]);
  const w = Math.min(ia.width, ib.width), h = Math.min(ia.height, ib.height);
  const pa = pixels(ia, w, h), pb = pixels(ib, w, h);
  const mask = a.mask || [];
  let changed = 0, strong = 0;
  for (let y = 0; y < h; y++) for (let x = 0; x < w; x++) {
    const i = (y * w + x) * 4;
    if (Math.abs(pa[i] - pb[i]) + Math.abs(pa[i + 1] - pb[i + 1]) + Math.abs(pa[i + 2] - pb[i + 2]) < 24) continue;
    if (mask.length && masked(mask, x, y)) continue;
    changed++;
    if (ratio(L(pa[i], pa[i + 1], pa[i + 2]), L(pb[i], pb[i + 1], pb[i + 2])) >= 3) strong++;
  }
  return { changed, strong };
}`;
export async function compareShots(page, a, b, mask = []) {
    const arg = JSON.stringify({ shots: [a, b], mask });
    return (await withTimeout(page.evaluate(`(${PIXEL_CHANGE_SCRIPT})(${arg})`), OP_TIMEOUT_MS, "compare screenshots"));
}
/**
 * Contrast of a graphic against what is behind it. The most common colour
 * in the screenshot is taken as the background (the control's fill or the
 * page); every pixel reaching 3:1 against it is counted. If the graphic
 * itself is the most common colour, the background pixels are what count,
 * so the result is the same either way. Returns that count and the best
 * ratio any pixel reaches.
 */
const GRAPHIC_CONTRAST_SCRIPT = `async (a) => {
  ${IMG_FN}
  const img = await load(a.shot);
  const w = img.width, h = img.height, p = pixels(img, w, h);
  const tally = new Map();
  for (let i = 0; i < p.length; i += 4) {
    const k = (p[i] >> 3) + ',' + (p[i + 1] >> 3) + ',' + (p[i + 2] >> 3);
    tally.set(k, (tally.get(k) || 0) + 1);
  }
  let top = null, n = -1;
  for (const [k, c] of tally) if (c > n) { n = c; top = k; }
  const [r, g, b] = top.split(',').map(v => (Number(v) << 3) + 4);
  const back = L(r, g, b);
  let strong = 0, best = 1;
  for (let i = 0; i < p.length; i += 4) {
    const q = ratio(L(p[i], p[i + 1], p[i + 2]), back);
    if (q > best) best = q;
    if (q >= 3) strong++;
  }
  return { strong, best };
}`;
export async function graphicContrast(page, s) {
    const arg = JSON.stringify({ shot: s });
    return (await withTimeout(page.evaluate(`(${GRAPHIC_CONTRAST_SCRIPT})(${arg})`), OP_TIMEOUT_MS, "graphic contrast"));
}
