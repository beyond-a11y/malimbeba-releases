import { withTimeout } from "./timeout.js";
import { FINDINGS_FN, COLOR_FN, VISIBILITY_FN, MARKS_FN } from "./inpage.js";
import { clipForMark, shot, compareShots, graphicContrast } from "./pixels.js";
const OP_TIMEOUT_MS = 15_000;
const review = (f, ruleId, title, detail, check, criterion = "1.4.11") => ({ ruleId, criterion, title, selector: f.selector, snippet: f.snippet, detail, check });
/** Focus-indicator nominees confirmed from screenshots per page; the rest go to review. */
const FOCUS_CONFIRM_MAX = 40;
/** Margin round the element in the screenshots, to include an outline drawn outside it. */
const FOCUS_SHOT_MARGIN_PX = 8;
/** Fewer pixels than this changing by 3:1 on focus means no visible focus change (a 1 px line 40 px long). */
const FOCUS_MIN_STRONG_PIXELS = 40;
/** Time for a focus transition to finish before the focused screenshot. */
const FOCUS_SETTLE_MS = 250;
/**
 * Focus indicators. The in-page pass nominates elements whose focus
 * outline is under 3:1, the colour of their own fill, or a box-shadow;
 * this screenshots each one unfocused and focused and counts pixels that
 * changed by at least 3:1. A nominee is reported only when fewer than
 * FOCUS_MIN_STRONG_PIXELS did (1.4.11 asks for a visible indicator, not a
 * size), so a state shown another way (a fill change, a ring on a child
 * element, seen on w3.org and ucla.edu) is not reported. Covered elements
 * are skipped: their screenshots would show the cover.
 */
export async function confirmFocusContrast(page, nominees) {
    const findings = [];
    const reviews = [];
    for (const n of nominees.slice(0, FOCUS_CONFIRM_MAX)) {
        const c = await clipForMark(page, "focus", n.index, FOCUS_SHOT_MARGIN_PX);
        if (!c)
            continue;
        const before = await shot(page, c.clip);
        await page.evaluate(`window.__a11yMarks.focus[${Number(n.index)}].focus({ preventScroll: true })`);
        await page.waitForTimeout(FOCUS_SETTLE_MS);
        const after = await shot(page, c.clip);
        const { strong } = await compareShots(page, before, after);
        if (strong >= FOCUS_MIN_STRONG_PIXELS)
            continue;
        findings.push({ ...n.finding, detail: `${n.finding.detail}, and focusing it changes only ${strong} pixel(s) by 3:1 or more (screenshots before and after focus), so the focused state is hard to see.` });
    }
    const rest = nominees.slice(FOCUS_CONFIRM_MAX);
    if (rest.length) {
        reviews.push(review(rest[0].finding, "focus-indicator-unchecked", `${rest.length} more focus indicator(s) not measured`, `Only the first ${FOCUS_CONFIRM_MAX} suspect focus indicators on a page are measured from screenshots; ${rest.length} more (the first is shown) were not.`, "Tab to each control and check that the focused state is clearly visible: an outline or other change with at least 3:1 contrast against the colours next to it."));
    }
    return { findings, reviews };
}
/**
 * Missing focus indicators (2.4.7). The in-page pass nominates controls whose
 * own CSS shows no outline or box-shadow when focused; this screenshots each
 * one unfocused and focused and reports it only when fewer than
 * FOCUS_MIN_STRONG_PIXELS changed by 3:1. A ring drawn by a wrapper
 * (:focus-within, seen on progressive.com) or by a pseudo-element is visible
 * in the screenshots, so it is not reported. Controls that cannot be
 * screenshot (covered, off screen) and those past the per-page limit go to review.
 */
export async function confirmFocusVisible(page, nominees) {
    const findings = [];
    const reviews = [];
    const unmeasured = [...nominees.slice(FOCUS_CONFIRM_MAX)];
    for (const n of nominees.slice(0, FOCUS_CONFIRM_MAX)) {
        await page.evaluate(`document.activeElement && document.activeElement.blur && document.activeElement.blur()`);
        const c = await clipForMark(page, "focusVisible", n.index, FOCUS_SHOT_MARGIN_PX);
        if (!c) {
            unmeasured.push(n);
            continue;
        }
        const before = await shot(page, c.clip);
        await page.evaluate(`window.__a11yMarks.focusVisible[${Number(n.index)}].focus({ preventScroll: true })`);
        await page.waitForTimeout(FOCUS_SETTLE_MS);
        const after = await shot(page, c.clip);
        const { strong } = await compareShots(page, before, after);
        if (strong >= FOCUS_MIN_STRONG_PIXELS)
            continue;
        findings.push({ ...n.finding, detail: `${n.finding.detail}, and focusing it changes only ${strong} pixel(s) by 3:1 or more (screenshots before and after focus).` });
    }
    if (unmeasured.length) {
        reviews.push(review(unmeasured[0].finding, "focus-visible-unchecked", `${unmeasured.length} control(s) with no focus outline in CSS not measured`, `These controls show no outline or box-shadow when focused, but were not screenshot (past the first ${FOCUS_CONFIRM_MAX} on a page, covered by another element, or off screen), so whether focus is visible another way is unknown. The first is shown.`, "Tab to each control and check that you can see where focus is.", "2.4.7"));
    }
    return { findings, reviews };
}
/** Icon-only controls measured from screenshots per page. */
const ICON_CHECK_MAX = 40;
const ICON_SHOT_MARGIN_PX = 4;
/** Fewer pixels than this at 3:1 against the background means the icon cannot be made out. */
const ICON_MIN_STRONG_PIXELS = 10;
/**
 * Icon-only controls: a link or button whose only identification is its
 * graphic. The graphic is measured from a screenshot against the most
 * common colour round it (the control's fill or the page). An image still
 * loading is sent to review rather than judged.
 */
export async function checkIconControls(page, nominees) {
    const findings = [];
    const reviews = [];
    for (const n of nominees.slice(0, ICON_CHECK_MAX)) {
        const loaded = await withTimeout(page.evaluate(`(() => {
      const el = window.__a11yMarks.icon[${Number(n.index)}];
      return Array.from(el.querySelectorAll('img')).every(i => i.complete && i.naturalWidth > 0);
    })()`), OP_TIMEOUT_MS, "icon images");
        if (!loaded) {
            reviews.push(review(n.finding, "icon-contrast-unmeasured", "Icon-only control: image not loaded", "Its image had not loaded when the page was measured, so its contrast could not be read.", "Check that the icon has at least 3:1 contrast against the colour behind it."));
            continue;
        }
        const c = await clipForMark(page, "icon", n.index, ICON_SHOT_MARGIN_PX);
        if (!c)
            continue;
        const { strong, best } = await graphicContrast(page, await shot(page, c.clip));
        if (strong >= ICON_MIN_STRONG_PIXELS)
            continue;
        findings.push({ ...n.finding, detail: `${n.finding.detail}, and in a screenshot only ${strong} pixel(s) reach 3:1 against the colour behind it (the best reaches ${best.toFixed(2)}:1), so it is hard to see.` });
    }
    const rest = nominees.slice(ICON_CHECK_MAX);
    if (rest.length) {
        reviews.push(review(rest[0].finding, "icon-contrast-unmeasured", `${rest.length} more icon-only control(s) not measured`, `Only the first ${ICON_CHECK_MAX} icon-only controls on a page are measured; ${rest.length} more (the first is shown) were not.`, "Check that each icon has at least 3:1 contrast against the colour behind it."));
    }
    return { findings, reviews };
}
/**
 * Pairs of a selected element and an unselected one of the same kind in the
 * same group (tabs, options, aria-current links, pressed buttons, checked
 * radios and checkboxes), found without clicking anything. For a native
 * input hidden behind a styled label, the label is what is compared.
 */
const STATE_PAIRS_SCRIPT = `(() => {
  ${FINDINGS_FN}
  ${COLOR_FN}
  ${VISIBILITY_FN}
  ${MARKS_FN}
  const MAX = ${12};
  const GROUP = '[role="tablist"],[role="listbox"],[role="radiogroup"],[role="group"],[role="toolbar"],[role="menu"],[role="menubar"],[role="tree"],[role="grid"],nav,ul,ol,fieldset,form';
  const CUSTOM_INPUT = (el) => el.tagName === 'INPUT' && (!isShown(el) || visuallyHidden(el, null) || getComputedStyle(el).appearance === 'none');
  const kinds = [
    { name: 'tab', sel: '[role="tab"][aria-selected="true"]', peer: '[role="tab"]', on: (e) => e.getAttribute('aria-selected') === 'true' },
    { name: 'option', sel: '[role="option"][aria-selected="true"]', peer: '[role="option"]', on: (e) => e.getAttribute('aria-selected') === 'true' },
    { name: 'current', sel: '[aria-current]:not([aria-current="false"])', peer: null, on: (e) => e.hasAttribute('aria-current') && e.getAttribute('aria-current') !== 'false' },
    { name: 'pressed', sel: '[aria-pressed="true"]', peer: '[aria-pressed]', on: (e) => e.getAttribute('aria-pressed') === 'true' },
    { name: 'checked', sel: '[role="radio"][aria-checked="true"],[role="checkbox"][aria-checked="true"],[role="switch"][aria-checked="true"],[role="menuitemradio"][aria-checked="true"],[role="menuitemcheckbox"][aria-checked="true"]', peer: null, on: (e) => e.getAttribute('aria-checked') === 'true' },
    { name: 'checked', sel: 'input[type="radio"]:checked,input[type="checkbox"]:checked', peer: null, on: (e) => e.checked, custom: true },
  ];
  const showOf = (el) => {
    if (el.tagName !== 'INPUT' || (isShown(el) && !visuallyHidden(el, null))) return el;
    return (el.labels && el.labels[0]) || (el.nextElementSibling && isShown(el.nextElementSibling) ? el.nextElementSibling : null);
  };
  const peerSel = (k, el) => k.peer || (el.tagName === 'INPUT' ? 'input[type="' + el.type + '"]' : el.getAttribute('role') ? '[role="' + el.getAttribute('role') + '"]' : el.tagName.toLowerCase());
  const textStyle = (el) => { const c = getComputedStyle(el); return { w: parseInt(c.fontWeight, 10) || 400, d: c.textDecorationLine, s: c.fontStyle, color: c.color }; };
  const out = [];
  const used = new Set();
  for (const k of kinds) {
    for (const s of Array.from(document.querySelectorAll(k.sel))) {
      if (out.length >= MAX || used.has(s)) continue;
      if (k.custom && !CUSTOM_INPUT(s)) continue;
      const sShow = showOf(s);
      if (!sShow || !isShown(sShow)) continue;
      const group = (s.closest && s.closest(GROUP)) || parentOf(s);
      if (!group) continue;
      const sr = sShow.getBoundingClientRect();
      const u = Array.from(group.querySelectorAll(peerSel(k, s))).find(e => {
        if (e === s || k.on(e) || e.disabled) return false;
        if (k.custom && !CUSTOM_INPUT(e)) return false;
        const sh = showOf(e);
        if (!sh || !isShown(sh)) return false;
        return Math.abs(sh.getBoundingClientRect().height - sr.height) <= 4;
      });
      if (!u) continue;
      used.add(s);
      const uShow = showOf(u);
      const a = textStyle(sShow), b = textStyle(uShow);
      add('serious', 'state-indicator-contrast', 'Selected state must be visible', '1.4.11', s,
        'This ' + (k.name === 'current' ? 'current item (aria-current)' : k.name === 'checked' ? 'checked control' : k.name === 'pressed' ? 'pressed button' : 'selected ' + k.name),
        'Show the selected state with something besides colour alone that has at least 3:1 contrast against the colours next to it: an underline, a border, a filled background or a check mark.');
      out.push({
        kind: k.name, sel: mark('stateSel', sShow), un: mark('stateUn', uShow), finding: findings.pop(),
        textStyleDiff: Math.abs(a.w - b.w) >= 200 || a.d !== b.d || a.s !== b.s,
        textColourDiff: a.color !== b.color,
      });
    }
  }
  return out;
})()`;
/** Pixels that must differ by 3:1 between a selected and an unselected element (a check mark in a 16 px box). */
const STATE_MIN_STRONG_PIXELS = 20;
/** Vertical margin, to include an underline drawn just outside the element. */
const STATE_SHOT_MARGIN_Y = 3;
/**
 * Selected and checked states, without clicking: screenshot a selected
 * element and an unselected neighbour of the same kind, leave out the
 * words, and count pixels that differ by 3:1. A bold, underlined or italic
 * difference also passes. A difference made only by colour, under 3:1,
 * goes to review (it may also fail 1.4.1 Use of Color); no difference at
 * all fails, except for aria-current, which WCAG does not require to show.
 */
export async function checkStateIndicators(page) {
    const findings = [];
    const reviews = [];
    const pairs = (await withTimeout(page.evaluate(STATE_PAIRS_SCRIPT), OP_TIMEOUT_MS, "state pairs"));
    for (const p of pairs) {
        if (p.textStyleDiff)
            continue;
        const a = await clipForMark(page, "stateSel", p.sel, 0, { marginY: STATE_SHOT_MARGIN_Y });
        const b = await clipForMark(page, "stateUn", p.un, 0, { marginY: STATE_SHOT_MARGIN_Y });
        if (!a || !b)
            continue;
        const { changed, strong } = await compareShots(page, await shot(page, a.clip), await shot(page, b.clip), [...a.text, ...b.text]);
        if (strong >= STATE_MIN_STRONG_PIXELS)
            continue;
        const what = `${p.finding.detail} looks like its unselected neighbour`;
        if (changed >= STATE_MIN_STRONG_PIXELS || p.textColourDiff) {
            reviews.push(review(p.finding, "state-indicator-colour", "Selected state shown by colour alone", `${what} except for a colour change under 3:1 (${strong} pixel(s) differ by 3:1, words left out).`, "Compare the selected item with the others. If only a colour change marks it, and that change is under 3:1 against the unselected colour, it fails 1.4.11 (and 1.4.1 Use of Color when colour is the only cue)."));
        }
        else if (p.kind === "current") {
            reviews.push(review(p.finding, "state-indicator-current", "Current page or step not shown visually", `${what}: no visible difference in screenshots.`, "Decide whether sighted users need to see which item is current (a step in a process usually does). If they do, mark it with an underline, border or fill with 3:1 contrast."));
        }
        else {
            findings.push({ ...p.finding, detail: `${what}: screenshots show no visible difference (words left out), so sighted users cannot tell which is selected.` });
        }
    }
    return { findings, reviews };
}
/**
 * Custom checkboxes, radios, switches and toggle buttons, for checking
 * their checked state by clicking. Marks the element to click ('toggle')
 * and what to screenshot ('toggleShow'), and records how to undo the click.
 */
const TOGGLE_SCRIPT = `(() => {
  ${FINDINGS_FN}
  ${COLOR_FN}
  ${VISIBILITY_FN}
  ${MARKS_FN}
  const SEL = 'input[type="checkbox"],input[type="radio"],[role="checkbox"],[role="radio"],[role="switch"],[role="menuitemcheckbox"],[role="menuitemradio"],button[aria-pressed],[role="button"][aria-pressed]';
  const out = [];
  for (const el of Array.from(document.querySelectorAll(SEL))) {
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') continue;
    let show = el;
    if (el.tagName === 'INPUT') {
      const hidden = !isShown(el) || visuallyHidden(el, null);
      if (!hidden && getComputedStyle(el).appearance !== 'none') continue; // drawn by the browser
      if (hidden) show = (el.labels && el.labels[0]) || el.nextElementSibling;
    }
    if (!show || !isShown(show)) continue;
    add('serious', 'state-indicator-contrast', 'Checked state must be visible', '1.4.11', el,
      'Clicking this ' + (el.getAttribute('role') || el.type || 'toggle') + ' changes its checked state',
      'Show the checked state with a mark (a tick, a filled dot, a moved knob) that has at least 3:1 contrast against the colours next to it.');
    out.push({ index: mark('toggle', el), show: mark('toggleShow', show), finding: findings.pop() });
  }
  return out;
})()`;
/** Reads the checked state of marked toggle i; clicks it; or undoes a radio click. */
const TOGGLE_STATE = (i) => `(() => { const e = window.__a11yMarks.toggle[${i}]; return e.tagName === 'INPUT' ? String(e.checked) : (e.getAttribute('aria-checked') || e.getAttribute('aria-pressed') || ''); })()`;
const TOGGLE_CLICK = (i) => `(() => {
  const e = window.__a11yMarks.toggle[${i}];
  const radio = e.type === 'radio' || e.getAttribute('role') === 'radio' || e.getAttribute('role') === 'menuitemradio';
  let prev = null;
  if (radio) {
    const scope = e.type === 'radio' ? (e.form || document) : (e.closest('[role="radiogroup"],[role="menu"],[role="group"]') || e.parentElement);
    prev = e.type === 'radio' ? Array.from(scope.querySelectorAll('input[type="radio"]')).find(r => r.name === e.name && r.checked) || null
      : Array.from(scope.querySelectorAll('[role="radio"],[role="menuitemradio"]')).find(r => r.getAttribute('aria-checked') === 'true') || null;
  }
  window.__a11yUndo = { radio, prev };
  e.click();
})()`;
const TOGGLE_UNDO = (i) => `(() => {
  const e = window.__a11yMarks.toggle[${i}], u = window.__a11yUndo || {};
  if (!u.radio) { e.click(); return; }
  if (u.prev && u.prev !== e) u.prev.click();
  else if (!u.prev && e.type === 'radio') e.checked = false;
})()`;
const TOGGLE_CHECK_MAX = 12;
const TOGGLE_SETTLE_MS = 200;
const TOGGLE_SHOT_MARGIN_PX = 4;
/**
 * Checked states by clicking, for demo audits of the user's own code: each
 * custom toggle is screenshotted, clicked, screenshotted again and clicked
 * back. Fails when the click changed the checked state but fewer than
 * STATE_MIN_STRONG_PIXELS changed by 3:1. On a live site nothing is
 * clicked; the custom toggles found go to review instead.
 */
export async function checkToggles(page, interactive) {
    const findings = [];
    const reviews = [];
    const toggles = (await withTimeout(page.evaluate(TOGGLE_SCRIPT), OP_TIMEOUT_MS, "toggles"));
    if (!toggles.length)
        return { findings, reviews };
    if (!interactive) {
        reviews.push(review(toggles[0].finding, "state-indicator-unchecked", `${toggles.length} custom checkbox, radio or toggle control(s): checked state not compared`, "Malimbe does not click controls on a live site, so the checked and unchecked looks of these custom controls (the first is shown) were not compared. Pairs already showing both states were compared without clicking.", "Check each one both ways: the checked state needs a mark (a tick, a filled dot, a moved knob) with at least 3:1 contrast against the colours next to it."));
        return { findings, reviews };
    }
    for (const t of toggles.slice(0, TOGGLE_CHECK_MAX)) {
        const c = await clipForMark(page, "toggleShow", t.show, TOGGLE_SHOT_MARGIN_PX);
        if (!c)
            continue;
        const before = await shot(page, c.clip);
        const was = await page.evaluate(TOGGLE_STATE(t.index));
        await page.evaluate(TOGGLE_CLICK(t.index));
        await page.waitForTimeout(TOGGLE_SETTLE_MS);
        const now = await page.evaluate(TOGGLE_STATE(t.index));
        const after = await shot(page, c.clip);
        await page.evaluate(TOGGLE_UNDO(t.index));
        await page.waitForTimeout(TOGGLE_SETTLE_MS);
        if (was === now)
            continue; // the click did not change the state; nothing to compare
        const { strong } = await compareShots(page, before, after, c.text);
        if (strong >= STATE_MIN_STRONG_PIXELS)
            continue;
        findings.push({ ...t.finding, detail: `${t.finding.detail}, but only ${strong} pixel(s) change by 3:1 or more (screenshots before and after the click, words left out), so checked and unchecked are hard to tell apart.` });
    }
    return { findings, reviews };
}
