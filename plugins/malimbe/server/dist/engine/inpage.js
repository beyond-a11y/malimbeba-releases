/**
 * Fragments of in-page JavaScript shared by the rendered checks (extract.ts,
 * nonText.ts, reflow.ts). Each is spliced into a script string that runs in
 * the browser, so these are source text, not functions.
 *
 * They are template literals: a regex escape such as \s must be written \\s
 * here, or the browser receives a bare "s". test/inpage-scripts.test.js
 * checks every template literal in src/engine for that.
 */
/** `findings` with add(), `reviews` with addReview(), snippetOf(), and parentOf() in the composed (shadow-crossing) tree. */
export const FINDINGS_FN = `
  const findings = [];
  const reviews = [];
  const snippetOf = (el) => {
    const attrs = Array.from(el.attributes || [])
      .filter(a => !a.name.startsWith('data-a11y-'))
      .map(a => a.value ? a.name + '="' + a.value.slice(0,40) + '"' : a.name).join(' ');
    return '<' + el.tagName.toLowerCase() + (attrs ? ' ' + attrs : '') + '>';
  };
  const add = (impact, ruleId, title, wcag, el, detail, fix) => {
    findings.push({ ruleId, title, wcag: [wcag], level: 'AA', impact, selector: el.tagName.toLowerCase(), snippet: snippetOf(el), detail, fix });
  };
  const addReview = (ruleId, criterion, title, el, detail, check) => {
    reviews.push({ ruleId, criterion, title, selector: el ? el.tagName.toLowerCase() : 'document', snippet: el ? snippetOf(el) : '', detail, check });
  };
  const parentOf = (n) => n.parentElement || (n.getRootNode && n.getRootNode().host) || null;`;
/** lum() (relative luminance of a CSS colour, null when fully transparent), effBg(), ratio(), outsideBg(). Needs parentOf. */
export const COLOR_FN = `
  const lum = (c) => {
    const m = String(c).match(/[\\d.]+/g);
    if (!m || m.length < 3) return null;
    if (m.length > 3 && parseFloat(m[3]) === 0) return null;
    const f = m.slice(0,3).map(v => { const s = v/255; return s <= 0.03928 ? s/12.92 : Math.pow((s+0.055)/1.055, 2.4); });
    return 0.2126*f[0] + 0.7152*f[1] + 0.0722*f[2];
  };
  const effBg = (el) => {
    for (let n = el; n && n.nodeType === 1; n = parentOf(n)) {
      const b = getComputedStyle(n).backgroundColor;
      if (b && !/rgba\\(0, 0, 0, 0\\)|transparent/.test(b)) return b;
    }
    return 'rgb(255,255,255)';
  };
  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);
  // The background around an element: its parent's effective background.
  const outsideBg = (el) => { const p = parentOf(el); return p ? effBg(p) : 'rgb(255,255,255)'; };`;
/** `all`: every element in the document, descending into open shadow roots. */
export const WALK_FN = `
  const all = [];
  (function walk(root) { root.querySelectorAll('*').forEach(e => { all.push(e); if (e.shadowRoot) walk(e.shadowRoot); }); })(document);`;
/**
 * isShown(el) and hasVisibleText(el). Visible text means a text node a
 * sighted user can see: laid out bigger than 2 px and not inside the
 * visually-hidden pattern (clip, clip-path inset(50%), a 1 px box), which
 * screen-reader-only labels use. Needs parentOf.
 */
export const VISIBILITY_FN = `
  const isShown = (el) => {
    for (let n = el; n && n.nodeType === 1; n = parentOf(n)) {
      const c = getComputedStyle(n);
      if (c.display === 'none' || c.visibility === 'hidden' || c.opacity === '0') return false;
    }
    const r = el.getBoundingClientRect();
    return r.width > 0 && r.height > 0;
  };
  const visuallyHidden = (n, stop) => {
    for (let a = n; a && a !== stop; a = parentOf(a)) {
      const c = getComputedStyle(a);
      if (c.clip && c.clip !== 'auto' && /rect\\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\\)/.test(c.clip)) return true;
      if (c.clipPath && c.clipPath.indexOf('inset(50%') === 0) return true;
      const r = a.getBoundingClientRect();
      if ((r.width <= 1 || r.height <= 1) && c.overflow !== 'visible') return true;
    }
    return false;
  };
  const hasVisibleText = (el) => {
    const roots = [el];
    if (el.shadowRoot) roots.push(el.shadowRoot);
    for (const root of roots) {
      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);
      let t;
      while ((t = w.nextNode())) {
        if (!t.textContent.trim() || !t.parentElement) continue;
        const c = getComputedStyle(t.parentElement);
        if (c.visibility !== 'visible' || c.opacity === '0' || parseFloat(c.fontSize) === 0) continue;
        const range = document.createRange();
        range.selectNodeContents(t);
        const r = range.getBoundingClientRect();
        if (r.width > 2 && r.height > 2 && !visuallyHidden(t.parentElement, parentOf(el))) return true;
      }
    }
    return false;
  };`;
/**
 * window.__a11yMarks: elements the in-page pass nominates for a pixel
 * check, held by reference (data attributes cannot be found inside shadow
 * roots with document.querySelector). mark(kind, el) returns the index.
 */
export const MARKS_FN = `
  const marks = (window.__a11yMarks = window.__a11yMarks || {});
  const mark = (kind, el) => { (marks[kind] = marks[kind] || []).push(el); return marks[kind].length - 1; };`;
