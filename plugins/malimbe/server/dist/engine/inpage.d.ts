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
export declare const FINDINGS_FN = "\n  const findings = [];\n  const reviews = [];\n  const snippetOf = (el) => {\n    const attrs = Array.from(el.attributes || [])\n      .filter(a => !a.name.startsWith('data-a11y-'))\n      .map(a => a.value ? a.name + '=\"' + a.value.slice(0,40) + '\"' : a.name).join(' ');\n    return '<' + el.tagName.toLowerCase() + (attrs ? ' ' + attrs : '') + '>';\n  };\n  const add = (impact, ruleId, title, wcag, el, detail, fix) => {\n    findings.push({ ruleId, title, wcag: [wcag], level: 'AA', impact, selector: el.tagName.toLowerCase(), snippet: snippetOf(el), detail, fix });\n  };\n  const addReview = (ruleId, criterion, title, el, detail, check) => {\n    reviews.push({ ruleId, criterion, title, selector: el ? el.tagName.toLowerCase() : 'document', snippet: el ? snippetOf(el) : '', detail, check });\n  };\n  const parentOf = (n) => n.parentElement || (n.getRootNode && n.getRootNode().host) || null;";
/** lum() (relative luminance of a CSS colour, null when fully transparent), effBg(), ratio(), outsideBg(). Needs parentOf. */
export declare const COLOR_FN = "\n  const lum = (c) => {\n    const m = String(c).match(/[\\d.]+/g);\n    if (!m || m.length < 3) return null;\n    if (m.length > 3 && parseFloat(m[3]) === 0) return null;\n    const f = m.slice(0,3).map(v => { const s = v/255; return s <= 0.03928 ? s/12.92 : Math.pow((s+0.055)/1.055, 2.4); });\n    return 0.2126*f[0] + 0.7152*f[1] + 0.0722*f[2];\n  };\n  const effBg = (el) => {\n    for (let n = el; n && n.nodeType === 1; n = parentOf(n)) {\n      const b = getComputedStyle(n).backgroundColor;\n      if (b && !/rgba\\(0, 0, 0, 0\\)|transparent/.test(b)) return b;\n    }\n    return 'rgb(255,255,255)';\n  };\n  const ratio = (a, b) => (Math.max(a, b) + 0.05) / (Math.min(a, b) + 0.05);\n  // The background around an element: its parent's effective background.\n  const outsideBg = (el) => { const p = parentOf(el); return p ? effBg(p) : 'rgb(255,255,255)'; };";
/** `all`: every element in the document, descending into open shadow roots. */
export declare const WALK_FN = "\n  const all = [];\n  (function walk(root) { root.querySelectorAll('*').forEach(e => { all.push(e); if (e.shadowRoot) walk(e.shadowRoot); }); })(document);";
/**
 * isShown(el) and hasVisibleText(el). Visible text means a text node a
 * sighted user can see: laid out bigger than 2 px and not inside the
 * visually-hidden pattern (clip, clip-path inset(50%), a 1 px box), which
 * screen-reader-only labels use. Needs parentOf.
 */
export declare const VISIBILITY_FN = "\n  const isShown = (el) => {\n    for (let n = el; n && n.nodeType === 1; n = parentOf(n)) {\n      const c = getComputedStyle(n);\n      if (c.display === 'none' || c.visibility === 'hidden' || c.opacity === '0') return false;\n    }\n    const r = el.getBoundingClientRect();\n    return r.width > 0 && r.height > 0;\n  };\n  const visuallyHidden = (n, stop) => {\n    for (let a = n; a && a !== stop; a = parentOf(a)) {\n      const c = getComputedStyle(a);\n      if (c.clip && c.clip !== 'auto' && /rect\\(0(px)?,? 0(px)?,? 0(px)?,? 0(px)?\\)/.test(c.clip)) return true;\n      if (c.clipPath && c.clipPath.indexOf('inset(50%') === 0) return true;\n      const r = a.getBoundingClientRect();\n      if ((r.width <= 1 || r.height <= 1) && c.overflow !== 'visible') return true;\n    }\n    return false;\n  };\n  const hasVisibleText = (el) => {\n    const roots = [el];\n    if (el.shadowRoot) roots.push(el.shadowRoot);\n    for (const root of roots) {\n      const w = document.createTreeWalker(root, NodeFilter.SHOW_TEXT);\n      let t;\n      while ((t = w.nextNode())) {\n        if (!t.textContent.trim() || !t.parentElement) continue;\n        const c = getComputedStyle(t.parentElement);\n        if (c.visibility !== 'visible' || c.opacity === '0' || parseFloat(c.fontSize) === 0) continue;\n        const range = document.createRange();\n        range.selectNodeContents(t);\n        const r = range.getBoundingClientRect();\n        if (r.width > 2 && r.height > 2 && !visuallyHidden(t.parentElement, parentOf(el))) return true;\n      }\n    }\n    return false;\n  };";
/**
 * window.__a11yMarks: elements the in-page pass nominates for a pixel
 * check, held by reference (data attributes cannot be found inside shadow
 * roots with document.querySelector). mark(kind, el) returns the index.
 */
export declare const MARKS_FN = "\n  const marks = (window.__a11yMarks = window.__a11yMarks || {});\n  const mark = (kind, el) => { (marks[kind] = marks[kind] || []).push(el); return marks[kind].length - 1; };";
