import { renderPageRaw, withTimeout } from "./render.js";
import { findOrderMismatches } from "./visualOrder.js";
import { FOCUSABLE_SELECTOR } from "./dom.js";
/**
 * The gap this closes: every existing audit tool inspects a single static
 * snapshot of the page (see axe.ts, render.ts's EXTRACT script). None of
 * them can answer "can a keyboard-only user actually reach every control,
 * in a sane order, without getting stuck?" -- that requires DRIVING the
 * page (real Tab/Shift+Tab key presses) and watching what happens, not
 * reading markup. Until now this was explicitly a manual gate (see
 * policy.ts's "keyboard-interaction" checklist item and
 * skills/accessibility-auditing/SKILL.md's "What automated checks cannot
 * do" -- "Keyboard interaction flows, focus order sensibility, and focus
 * trapping require manual operation").
 *
 * This does NOT verify a component's full keyboard CONTRACT (arrow keys
 * inside a tablist, Escape closing a dialog, etc. -- that's pattern-specific
 * and still belongs to a11y_audit_demo's manual-gate disclosure and
 * hand-written interaction tests). It verifies the three things that are
 * pattern-agnostic and apply to every interactive page: every visible,
 * enabled candidate is reachable by Tab; Tab (and Shift+Tab) never gets
 * stuck; and focus order roughly tracks visual (top-to-bottom) layout.
 *
 * In-page scripts below are template literals: a regex escape such as \s
 * must be written \\s, or the browser receives a bare "s" (the 2026-12-15
 * UCLA run printed "Univer ity" for exactly this reason).
 * test/inpage-scripts.test.js guards every engine file against it.
 */
/** Shared in-page helper: a short, human-readable label for an element. */
const DESC_FN = `
  const desc = (el) => {
    const t = el.tagName.toLowerCase();
    const id = el.id ? '#' + el.id : '';
    const cls = !id ? (el.getAttribute('class') || '').trim().split(/\\s+/)[0] : '';
    const text = (el.textContent || '').replace(/\\s+/g, ' ').trim().slice(0, 40);
    return t + id + (cls ? '.' + cls : '') + (text ? ' "' + text + '"' : '');
  };`;
/**
 * Shared in-page helper: the element that really has focus.
 * document.activeElement stops at a shadow host or an iframe, so focus on
 * a control inside a web component (a consent banner, a design-system
 * button) or a same-origin frame used to read as the unmarked host and was
 * never counted. This follows shadowRoot.activeElement and same-origin
 * frames down; a cross-origin frame is flagged for the Node side, which
 * can reach into it through Playwright's frame API.
 */
const DEEP_ACTIVE_FN = `
  const deepActive = (doc) => {
    let el = doc.activeElement;
    if (!el || el === doc.body || el === doc.documentElement) return null;
    let ox = 0, oy = 0, depth = 0, crossOriginFrame = false;
    for (let i = 0; i < 32; i++) {
      if (el.shadowRoot && el.shadowRoot.activeElement) { el = el.shadowRoot.activeElement; continue; }
      if (el.tagName === 'IFRAME' || el.tagName === 'FRAME') {
        let inner = null;
        try { inner = el.contentDocument; } catch (e) { inner = null; }
        if (!inner) { crossOriginFrame = true; break; }
        const a = inner.activeElement;
        if (!a || a === inner.body || a === inner.documentElement) break;
        const fr = el.getBoundingClientRect();
        ox += fr.left; oy += fr.top; depth++;
        el = a;
        continue;
      }
      break;
    }
    return { el, ox, oy, depth, crossOriginFrame };
  };`;
/** Marks each focusable candidate with a stable id before walking, so a
 *  revisit is detected by identity, not by a selector guess that two
 *  similar-looking elements could collide on. */
const MARK_CANDIDATES_SCRIPT = `(() => {
  const SEL = ${JSON.stringify(FOCUSABLE_SELECTOR)};
  const isVisible = (el) => {
    const cs = getComputedStyle(el);
    if (cs.display === 'none' || cs.visibility === 'hidden' || cs.visibility === 'collapse') return false;
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const all = [];
  (function walk(root) { root.querySelectorAll('*').forEach(e => { all.push(e); if (e.shadowRoot) walk(e.shadowRoot); }); })(document);
  ${DESC_FN}
  // A named radio group is one Tab stop (arrow keys move inside it): the checked radio,
  // or the first enabled one when none is checked. The others are not Tab targets.
  const isRadioTabStop = (el) => {
    if (el.tagName !== 'INPUT' || el.type !== 'radio' || !el.name) return true;
    const scope = el.form || el.getRootNode();
    const group = Array.from(scope.querySelectorAll('input[type="radio"]'))
      .filter((r) => r.name === el.name && r.form === el.form && !r.disabled);
    const checked = group.find((r) => r.checked);
    return checked ? checked === el : group[0] === el;
  };
  const candidates = all.filter((el) => {
    if (!el.matches || !el.matches(SEL)) return false;
    if (el.hasAttribute('disabled')) return false;
    if (el.closest && el.closest('[aria-hidden="true"]')) return false;
    if (el.closest && el.closest('[inert]')) return false;
    const t = el.getAttribute('tabindex');
    if (t !== null && parseInt(t, 10) < 0) return false;
    // Hidden by an ancestor the box test misses: the content of a closed <details>
    // (content-visibility) and similar. checkVisibility is the browser's own answer.
    if (el.checkVisibility && !el.checkVisibility({ visibilityProperty: true })) return false;
    if (!isRadioTabStop(el)) return false;
    return isVisible(el);
  });
  candidates.forEach((el, i) => el.setAttribute('data-a11y-walk-id', String(i)));
  return candidates.map((el, i) => {
    const r = el.getBoundingClientRect();
    return {
      id: i,
      selector: desc(el),
      snippet: '<' + el.tagName.toLowerCase() + (el.id ? ' id="' + el.id + '"' : '') + '>',
      x: Math.round(r.left),
      y: Math.round(r.top),
    };
  });
})()`;
/** Reads the element that really has focus after one Tab press: its walk
 *  id (if it's a marked candidate), a stable identity key either way, its
 *  visual position, and the dialog layer it sits in, if any. A layer is the
 *  nearest ancestor (crossing shadow boundaries) with role=dialog or
 *  alertdialog, a <dialog>, or aria-modal="true"; it is registered on the
 *  window so the walk can test or set it aside later by index. */
const READ_ACTIVE_SCRIPT = `((step) => {
  ${DEEP_ACTIVE_FN}
  ${DESC_FN}
  const hit = deepActive(document);
  if (!hit) return null;
  const el = hit.el;
  const parentOf = (n) => {
    if (n.parentElement) return n.parentElement;
    const root = n.getRootNode ? n.getRootNode() : null;
    return root && root !== n && root.host ? root.host : null;
  };
  const path = [];
  for (let n = el; n && path.length < 40; n = parentOf(n)) {
    const p = n.parentNode;
    const sibs = p && p.children ? Array.prototype.filter.call(p.children, (c) => c.tagName === n.tagName) : [];
    path.push(n.tagName.toLowerCase() + (sibs.length > 1 ? ':' + sibs.indexOf(n) : ''));
  }
  const idAttr = hit.depth === 0 && el.getAttribute ? el.getAttribute('data-a11y-walk-id') : null;
  let layer = null;
  for (let n = el; n; n = parentOf(n)) {
    const role = n.getAttribute('role');
    if (role !== 'dialog' && role !== 'alertdialog' && n.tagName !== 'DIALOG' && n.getAttribute('aria-modal') !== 'true') continue;
    const reg = (window.__a11yWalkLayers = window.__a11yWalkLayers || []);
    let index = reg.indexOf(n);
    if (index < 0) { reg.push(n); index = reg.length - 1; }
    const root = n.getRootNode();
    const lb = n.getAttribute('aria-labelledby');
    const lbText = lb && root.getElementById
      ? lb.split(/\\s+/).map((id) => { const t = root.getElementById(id); return t ? t.textContent : ''; }).join(' ')
      : '';
    layer = {
      index,
      selector: desc(n).split(' "')[0],
      label: (n.getAttribute('aria-label') || lbText || '').replace(/\\s+/g, ' ').trim().slice(0, 60),
      role: role || n.tagName.toLowerCase(),
      ariaModal: n.getAttribute('aria-modal'),
    };
    break;
  }
  // Positions are relative to the window, and Tab scrolls. So the previous stop is measured
  // again now: both are then seen in the same view, whatever scrolled in between.
  // One Tab press can be read more than once (see readSettled); "previous" is the stop of an earlier press.
  const walk = (window.__a11yWalk = window.__a11yWalk || { step: -1, now: null, before: null });
  if (walk.step !== step) { walk.step = step; walk.before = walk.now; }
  walk.now = el;
  const before = walk.before;
  const place = (n) => {
    if (!n.isConnected || !n.getClientRects().length) return null;
    // Focus was inside a frame this page can't read: the frame's own box is not where the previous stop was.
    if (n !== el && /^I?FRAME$/.test(n.tagName)) return null;
    const box = n.getBoundingClientRect();
    // Moved to where no scrolling can show it (a skip link put away on blur): not where it was seen.
    const own = n.ownerDocument.defaultView;
    if (box.bottom + own.scrollY <= 0 || box.right + own.scrollX <= 0) return null;
    let x = box.left, y = box.top;
    for (let w = n.ownerDocument.defaultView; w && w !== window && w.frameElement; w = w.parent) {
      const f = w.frameElement.getBoundingClientRect();
      x += f.left; y += f.top;
    }
    return { x: Math.round(x), y: Math.round(y) };
  };
  const r = el.getBoundingClientRect();
  return {
    id: idAttr !== null && idAttr !== undefined ? Number(idAttr) : null,
    prevNow: before ? place(before) : null,
    stayed: before === el,
    scrollY: Math.round(window.scrollY),
    x: Math.round(r.left + hit.ox),
    y: Math.round(r.top + hit.oy),
    key: idAttr !== null && idAttr !== undefined ? 'id:' + idAttr : 'f' + hit.depth + ':' + path.join('<'),
    label: desc(el),
    crossOriginFrame: hit.crossOriginFrame,
    layer,
  };
})`;
/** The deep-focused element itself, as a handle (for entering a cross-origin frame). */
const DEEP_ACTIVE_ELEMENT_SCRIPT = `(() => {
  ${DEEP_ACTIVE_FN}
  const hit = deepActive(document);
  return hit ? hit.el : null;
})()`;
/** Is registered layer i still rendered? */
const LAYER_IS_OPEN_SCRIPT = `(i) => {
  const n = (window.__a11yWalkLayers || [])[i];
  if (!n || !n.isConnected) return false;
  const r = n.getBoundingClientRect();
  return getComputedStyle(n).visibility !== 'hidden' && r.width > 0 && r.height > 0;
}`;
/** Hide registered layer i, so the walk can check what is behind it. */
const SET_ASIDE_LAYER_SCRIPT = `(i) => {
  const n = (window.__a11yWalkLayers || [])[i];
  if (!n) return false;
  n.setAttribute('inert', '');
  n.style.setProperty('display', 'none', 'important');
  return true;
}`;
/** Put the sequential-focus starting point back at the top of the page.
 *  Needed after a layer closes or is hidden: when the focused element is
 *  removed, Chromium can leave the page without focus at all, so later Tab
 *  presses never reach the document (seen live on ucla.edu, 2026-12-15:
 *  Escape removed the consent dialog and every later Tab stayed on BODY). */
const RESET_FOCUS_START_SCRIPT = `(() => {
  // Focus stays on this marker until the next Tab moves on from it. It has
  // tabindex=-1, so it is never a stop in the Tab sequence itself, and it was
  // added after candidates were marked, so it is never counted.
  let start = document.getElementById('a11y-walk-start');
  if (!start) {
    start = document.createElement('span');
    start.id = 'a11y-walk-start';
    start.tabIndex = -1;
    start.style.cssText = 'position:absolute;top:0;left:0;width:1px;height:1px;overflow:hidden;';
  }
  document.body.prepend(start);
  start.focus();
  return document.activeElement === start;
})()`;
const OP_TIMEOUT_MS = 15_000;
/** Consecutive revisits without reaching a new element before a cycle is a trap. */
const STAGNANT_LIMIT = 4;
/** A cycle back to the first stop that visited more distinct stops than this is a lap of the page, not a trap. */
const SMALL_CYCLE = 8;
/** Consecutive focus stops on unmarked elements (cross-origin embeds, unmarked widgets) before the walk stops as incomplete. */
const UNMARKED_RUN_LIMIT = 40;
const MAX_LAYERS_SET_ASIDE = 3;
/** Wait after pressing Escape on a dialog layer before checking whether it closed. */
const LAYER_SETTLE_MS = 600;
const MAX_FRAME_DEPTH = 4;
function emptyResult(url, error) {
    return {
        url,
        expectedCount: 0,
        reachedCount: 0,
        unreachable: [],
        trapped: false,
        steps: 0,
        incomplete: false,
        layers: [],
        orderMismatches: [],
        findings: [],
        error,
    };
}
/** Read the focused element; when it is a cross-origin frame, read inside it too. */
async function readActive(page, step) {
    const top = (await withTimeout(page.evaluate(`${READ_ACTIVE_SCRIPT}(${step})`), OP_TIMEOUT_MS, "read active element"));
    if (!top || !top.crossOriginFrame)
        return top;
    let read = top;
    let scope = page;
    for (let depth = 0; read.crossOriginFrame && depth < MAX_FRAME_DEPTH; depth++) {
        const handle = await withTimeout(scope.evaluateHandle(DEEP_ACTIVE_ELEMENT_SCRIPT), OP_TIMEOUT_MS, "find focused frame");
        try {
            const frame = await handle.asElement()?.contentFrame();
            if (!frame)
                break;
            const inner = (await withTimeout(frame.evaluate(`${READ_ACTIVE_SCRIPT}(${step})`), OP_TIMEOUT_MS, "read active element in frame"));
            if (!inner)
                break; // the frame itself has focus, nothing inside it
            read = {
                id: null,
                x: read.x + inner.x,
                y: read.y + inner.y,
                // Still inside this frame: the frame knows the previous stop. Just arrived: the page does.
                prevNow: !read.stayed ? read.prevNow : inner.prevNow ? { x: read.x + inner.prevNow.x, y: read.y + inner.prevNow.y } : null,
                scrollY: read.scrollY,
                frame: { key: read.key, scrollY: inner.scrollY },
                stayed: inner.stayed,
                key: `${read.key} >> ${inner.key}`,
                label: `${read.label} >> ${inner.label}`,
                crossOriginFrame: inner.crossOriginFrame,
                layer: read.layer,
            };
            scope = frame;
        }
        finally {
            await handle.dispose?.();
        }
    }
    return read;
}
/**
 * Where the previous stop is now. When it can't be measured again (it hid or went away on blur, or it was
 * inside a frame the page can't read), use where it was, moved by what has scrolled since. A scroll box
 * around it is not seen then.
 */
export function placePrevious(prev, cur) {
    if (cur.prevNow)
        return cur.prevNow;
    const inFrame = prev.frame && cur.frame && prev.frame.key === cur.frame.key ? prev.frame.scrollY - cur.frame.scrollY : 0;
    return { x: prev.x, y: prev.y + prev.scrollY - cur.scrollY + inFrame };
}
/** How long to wait for focus to finish moving into or out of a frame. */
const FRAME_FOCUS_SETTLE_MS = 500;
/**
 * Read focus after a Tab press. A sandboxed or cross-origin frame runs in its own process, so focus arrives
 * a moment after the key press returns: read at once, it can still be nowhere, on the last stop, or on the
 * frame with nothing focused inside it. On a page with frames, read again until it is none of these.
 */
async function readSettled(page, step, previousKey) {
    let read = await readActive(page, step);
    if (page.frames().length < 2)
        return read;
    const settled = (r) => !!r && r.key !== previousKey && !r.crossOriginFrame;
    const deadline = Date.now() + FRAME_FOCUS_SETTLE_MS;
    while (!settled(read) && Date.now() < deadline) {
        await page.waitForTimeout(25);
        read = await readActive(page, step);
    }
    return read;
}
/** The dialog layer every read in a focus cycle shares, if there is one. */
function sharedLayer(cycle) {
    const first = cycle[0]?.layer;
    if (!first)
        return null;
    return cycle.every((r) => r.layer?.index === first.index) ? first : null;
}
/** A dialog layer holds focus: try Escape; if it stays open, hide it so the page behind it can be walked. */
async function getPastLayer(page, layer, cycle) {
    // Called as `(fn)(index)`: Playwright evaluates a string as an expression and does not pass an arg to a function-valued string.
    await page.keyboard.press("Escape");
    // Let a closing dialog finish (exit animations, focus-return scripts) before
    // judging it; without this the UCLA banner's cleanup sometimes pulled focus
    // back after the walk had moved on, which read as a trap.
    await page.waitForTimeout(LAYER_SETTLE_MS);
    const stillOpen = (await withTimeout(page.evaluate(`(${LAYER_IS_OPEN_SCRIPT})(${Number(layer.index)})`), OP_TIMEOUT_MS, "check layer"));
    if (stillOpen)
        await withTimeout(page.evaluate(`(${SET_ASIDE_LAYER_SCRIPT})(${Number(layer.index)})`), OP_TIMEOUT_MS, "set layer aside");
    await withTimeout(page.evaluate(RESET_FOCUS_START_SCRIPT), OP_TIMEOUT_MS, "reset focus start");
    return {
        selector: layer.selector,
        label: layer.label,
        role: layer.role,
        ariaModal: layer.ariaModal,
        controlsInCycle: new Set(cycle.map((r) => r.key)).size,
        escapeClosed: !stillOpen,
    };
}
/**
 * Press Tab until the walk ends: naturally (focus leaves the document, or
 * laps back to where it started), in a trap, or at a limit. A short cycle
 * inside one dialog layer is not reported as a trap: the layer is noted,
 * Escape is tried, and if it stays open it is set aside and the walk
 * restarts from the top in a new segment.
 */
async function walk(page, candidateCount, maxSteps) {
    const out = { segments: [[]], seen: new Set(), layers: [], steps: 0, endedNaturally: false };
    let lap = new Set();
    let firstKey;
    let lastMarkedId = -1;
    let maxMarkedId = -1;
    let stagnant = 0;
    let consecutiveNull = 0;
    let unmarkedRun = 0;
    const segment = () => out.segments[out.segments.length - 1];
    const noteNew = (cur) => {
        lap.add(cur.key);
        if (cur.id === null)
            return;
        out.seen.add(cur.id);
        lastMarkedId = cur.id;
        maxMarkedId = Math.max(maxMarkedId, cur.id);
    };
    while (out.steps < maxSteps) {
        await page.keyboard.press("Tab");
        out.steps++;
        const cur = await readSettled(page, out.steps, segment().at(-1)?.key);
        if (!cur) {
            // Two Tabs in a row that leave the document is the natural end of
            // the page (focus wrapped past the last control) -- not a trap.
            if (++consecutiveNull >= 2) {
                if (out.layers.length && segment().length === 0) {
                    // Right after a dialog closed or was set aside, Tab never got back
                    // into the page: that is not the end of the page, so don't report
                    // everything after it as unreachable.
                    out.stopReason = "after the dialog closed or was set aside, Tab no longer moved focus into the page";
                    return out;
                }
                out.endedNaturally = true;
                return out;
            }
            continue;
        }
        consecutiveNull = 0;
        const seg = segment();
        const prev = seg[seg.length - 1];
        if (prev)
            cur.prevNow = placePrevious(prev, cur);
        seg.push(cur);
        unmarkedRun = cur.id === null ? unmarkedRun + 1 : 0;
        if (unmarkedRun >= UNMARKED_RUN_LIMIT) {
            out.stopReason = `focus stayed on ${unmarkedRun} elements in a row outside the checked set (last: ${cur.label}), such as a cross-origin embed, so the walk stopped there`;
            return out;
        }
        if (firstKey === undefined) {
            firstKey = cur.key;
            noteNew(cur);
            continue;
        }
        if (!lap.has(cur.key)) {
            stagnant = 0;
            noteNew(cur);
            continue;
        }
        const cycle = seg.slice(seg.findIndex((r) => r.key === cur.key));
        // Back at the first stop after visiting others, or with every candidate
        // already seen (a page with a single control laps onto itself).
        const isLapBack = cur.key === firstKey && (lap.size >= 2 || out.seen.size >= candidateCount);
        stagnant++;
        if (!isLapBack && stagnant < STAGNANT_LIMIT)
            continue;
        const layer = sharedLayer(cycle);
        if (layer && out.layers.length < MAX_LAYERS_SET_ASIDE) {
            out.layers.push(await getPastLayer(page, layer, cycle));
            out.segments.push([]);
            lap = new Set();
            firstKey = undefined;
            lastMarkedId = maxMarkedId = -1;
            stagnant = unmarkedRun = 0;
            continue;
        }
        // Headless Chromium loops Tab within the page rather than leaving the
        // document, so returning to the first stop after a real lap (every
        // candidate seen, the DOM-last one just before, or a long cycle) is the
        // clean end of the walk, not a trap -- confirmed live (a plain
        // 3-button fixture was misreported as trapped before this check).
        if (isLapBack && (out.seen.size >= candidateCount || lastMarkedId === maxMarkedId || lap.size > SMALL_CYCLE)) {
            // The wrap back to the first stop is not a step in the page's focus
            // order: left in, it reads as a jump from the bottom of the page to
            // the top and is reported as a 2.4.3 focus-order mismatch.
            seg.pop();
            out.endedNaturally = true;
            return out;
        }
        if (stagnant >= STAGNANT_LIMIT) {
            out.trap = { at: cur, repeats: stagnant };
            return out;
        }
    }
    out.stopReason = `the step cap (${maxSteps} Tab presses) was reached`;
    return out;
}
function buildFindings(outcome, unreachable, incomplete, trapAt, orderMismatches) {
    const findings = [];
    if (incomplete && unreachable.length) {
        // Not reaching an element before the walk stopped is not evidence it is
        // unreachable, so no per-element 2.1.1 failures from an incomplete walk.
        findings.push({
            ruleId: "keyboard-walk-incomplete",
            title: "Keyboard walk did not finish, so reachability is unverified",
            wcag: ["2.1.1"],
            level: "A",
            impact: "moderate",
            selector: "document",
            snippet: "",
            detail: `The walk stopped because ${outcome.stopReason}. ${unreachable.length} element(s) were not reached before it stopped; they are not reported as unreachable.`,
            fix: "Re-run with a higher max_steps, or check the remaining elements by hand.",
        });
    }
    else {
        for (const u of unreachable) {
            findings.push({
                ruleId: "keyboard-unreachable",
                title: "Interactive element is not reachable by keyboard",
                wcag: ["2.1.1"],
                level: "A",
                impact: "critical",
                selector: u.selector,
                snippet: u.snippet,
                detail: `${u.selector} is visible and enabled but the Tab walk never focused it.`,
                fix: "Confirm it is a natively focusable element, or has tabindex=\"0\" and is not aria-hidden, inert, or removed from the tab sequence by a script.",
            });
        }
    }
    if (trapAt) {
        findings.push({
            ruleId: "keyboard-trap",
            title: "Keyboard focus is trapped",
            wcag: ["2.1.2"],
            level: "A",
            impact: "critical",
            selector: trapAt,
            snippet: "",
            detail: `Tab repeatedly returned to ${trapAt} without reaching a new control (checked ${outcome.trap?.repeats ?? 0} repeats before stopping).`,
            fix: "Ensure Tab/Shift+Tab can always move on. A deliberate trap (an open modal) must have an explicit, working escape route (Escape key, close button) back out.",
        });
    }
    for (const l of outcome.layers.filter((x) => !x.escapeClosed)) {
        const named = l.label ? ` "${l.label}"` : "";
        const modalNote = l.ariaModal === "true" ? "" : ` It is not marked aria-modal="true"${l.ariaModal === "false" ? " (it says aria-modal=\"false\")" : ""}, so screen-reader users are told the page behind it is still available although Tab cannot reach it.`;
        findings.push({
            ruleId: "keyboard-focus-contained",
            title: "A dialog holds keyboard focus until it is dismissed",
            wcag: ["2.1.2"],
            level: "A",
            impact: "serious",
            selector: l.selector,
            snippet: "",
            detail: `Tab cycled among ${l.controlsInCycle} control(s) inside ${l.selector}${named} (role ${l.role}) and never reached the rest of the page; Escape did not close it.${modalNote} The walk hid it to check the page behind it, so a keyboard user must first use one of its own controls.`,
            fix: "Confirm a control in it closes it and returns focus to the page (needs a manual check). If it is meant to block the page, mark it aria-modal=\"true\" and support Escape where dismissal is allowed; if not, let Tab move past it.",
        });
    }
    for (const m of orderMismatches) {
        findings.push({
            ruleId: "focus-order-mismatch",
            title: "Focus order does not follow the visual layout",
            wcag: ["2.4.3"],
            level: "A",
            impact: "moderate",
            selector: m.to,
            snippet: "",
            detail: `${m.detail} (from ${m.from} to ${m.to}). Some jumps are intentional (e.g. a skip link) -- confirm this one reads sensibly to a keyboard user.`,
            fix: "Match DOM order to reading order, or use CSS that does not visually reorder focusable content away from its DOM position.",
        });
    }
    return findings;
}
/**
 * Drive real Tab/Shift+Tab key presses through a rendered page and report
 * what a keyboard-only user would actually experience: elements that are
 * visible and enabled but never reached, a Tab sequence that loops without
 * making progress (a trap), a dialog layer that holds focus until it is
 * dismissed, and focus order that jumps backward against the visual layout
 * (WCAG 2.4.3-adjacent heuristic -- flagged for review, not asserted as a
 * hard failure, since some backward jumps are intentional, e.g. a "skip to
 * content" link).
 */
export async function runKeyboardWalkthrough(url, opts = {}) {
    const maxSteps = opts.maxSteps ?? 150;
    const page = await renderPageRaw(url);
    if (!page.ok || !page.page) {
        return emptyResult(url, page.error ?? "Could not open a browser page. Playwright/Chromium is required for a keyboard walkthrough.");
    }
    try {
        const candidates = (await withTimeout(page.page.evaluate(MARK_CANDIDATES_SCRIPT), OP_TIMEOUT_MS, "mark candidates"));
        const byId = new Map(candidates.map((c) => [c.id, c]));
        const labelOf = (r) => (r.id !== null ? byId.get(r.id)?.selector ?? `element ${r.id}` : r.label);
        await page.page.evaluate(() => {
            document.activeElement?.blur?.();
        });
        // Start at the top of the page. A page that moves focus when it loads (a script that focuses the
        // step heading, a field with autofocus) leaves the Tab sequence starting there, so the walk began
        // mid-page and the wrap from the last control to the first was reported as a focus-order jump.
        // If the marker cannot take focus (a modal dialog is open), the walk starts where it did before.
        await withTimeout(page.page.evaluate(RESET_FOCUS_START_SCRIPT), OP_TIMEOUT_MS, "start at the top");
        const outcome = await walk(page.page, candidates.length, maxSteps);
        const trapAt = outcome.trap ? labelOf(outcome.trap.at) : undefined;
        const incomplete = !outcome.trap && !outcome.endedNaturally;
        const unreachable = candidates.filter((c) => !outcome.seen.has(c.id)).map((c) => ({ selector: c.selector, snippet: c.snippet }));
        // Per segment: hiding a layer restarts the walk at the top, which is not a focus-order jump.
        const orderMismatches = outcome.segments.flatMap((seg) => findOrderMismatches(seg, labelOf, "Focus"));
        return {
            url,
            expectedCount: candidates.length,
            reachedCount: outcome.seen.size,
            unreachable,
            trapped: Boolean(outcome.trap),
            trapAt,
            steps: outcome.steps,
            incomplete,
            ...(incomplete ? { stopReason: outcome.stopReason } : {}),
            layers: outcome.layers,
            orderMismatches,
            findings: buildFindings(outcome, unreachable, incomplete, trapAt, orderMismatches),
        };
    }
    catch (e) {
        return emptyResult(url, `Keyboard walkthrough failed: ${e?.message ?? "unknown error"}`);
    }
    finally {
        await page.close();
    }
}
