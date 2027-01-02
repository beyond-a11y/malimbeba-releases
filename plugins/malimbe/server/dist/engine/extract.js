import { withTimeout } from "./timeout.js";
import { FINDINGS_FN, COLOR_FN, WALK_FN, VISIBILITY_FN, MARKS_FN } from "./inpage.js";
const OP_TIMEOUT_MS = 15_000;
/**
 * The main in-page pass. Runs inside the browser, so it has computed
 * styles, layout geometry and shadow roots, none of which survive a static
 * fetch. Reports computed text contrast (1.4.3), missing focus indicators
 * (2.4.7), form-field and checkbox/radio boundaries (1.4.11) and target
 * size (2.5.8); nominates focus indicators and icon-only controls for the
 * pixel checks in nonText.ts; and records what the page contains.
 */
const EXTRACT = `(() => {
  const FOCUS_SEL = 'a[href],button,input,select,textarea,[tabindex]';
  ${FINDINGS_FN}
  ${COLOR_FN}
  ${WALK_FN}
  ${VISIBILITY_FN}
  ${MARKS_FN}
  const focusNominees = [];
  const focusVisibleNominees = [];
  const iconNominees = [];
  const nominate = (list, kind, el) => list.push({ index: mark(kind, el), finding: findings.pop() });

  // Non-text contrast (WCAG 1.4.11), boundaries. A text field, select or
  // textarea has to be identifiable as a field, so at least one of its edges
  // has to reach 3:1 against what surrounds it: a border on any side (an
  // underline-only style counts), its own fill, or a box-shadow ring.
  // Inactive (disabled) controls are exempt, as the criterion allows.
  const FIELD_WRAP_PX = 16;
  const NON_FIELD = ['hidden','checkbox','radio','range','color','file','image','submit','button','reset'];
  const isField = (el) => {
    if (!el.matches || !el.matches('input,select,textarea') || el.disabled) return false;
    return el.tagName !== 'INPUT' || !NON_FIELD.includes((el.getAttribute('type') || 'text').toLowerCase());
  };
  const edgeContrast = (cs, around) => {
    let best = 1;
    for (const side of ['Top','Right','Bottom','Left']) {
      const st = cs['border' + side + 'Style'];
      if (parseFloat(cs['border' + side + 'Width']) < 1 || st === 'none' || st === 'hidden') continue;
      const L = lum(cs['border' + side + 'Color']);
      if (L !== null) best = Math.max(best, ratio(L, around));
    }
    const fill = lum(cs.backgroundColor);
    if (fill !== null) best = Math.max(best, ratio(fill, around));
    const ring = cs.boxShadow && cs.boxShadow !== 'none' ? cs.boxShadow.match(/rgba?\\([^)]*\\)/) : null;
    const L = ring ? lum(ring[0]) : null;
    if (L !== null) best = Math.max(best, ratio(L, around));
    return best;
  };

  // Custom checkboxes and radios (1.4.11). A browser-drawn control passes;
  // a custom one (appearance:none, a role=checkbox element, or a hidden
  // native input with a styled stand-in) has to draw a box whose edge or
  // fill reaches 3:1. The box is looked for on the control, its label, the
  // element after it, and their ::before/::after, as a roughly square shape
  // 8-48 px. No box found, or a box holding an SVG/image glyph whose colours
  // can't be read from styles, goes to human review, not to a pass.
  const CHOICE_SEL = 'input[type="checkbox"],input[type="radio"],[role="checkbox"],[role="radio"],[role="switch"],[role="menuitemcheckbox"],[role="menuitemradio"]';
  const squareish = (w, h) => w >= 8 && w <= 48 && h >= 8 && h <= 48 && w / h >= 0.5 && w / h <= 2;
  const boxesFor = (el, hiddenNative) => {
    const out = [];
    const consider = (n) => {
      const r = n.getBoundingClientRect();
      if (squareish(r.width, r.height) && isShown(n)) out.push({ cs: getComputedStyle(n), around: lum(outsideBg(n)), glyph: !!n.querySelector('svg,img') });
      for (const which of ['::before', '::after']) {
        const c = getComputedStyle(n, which);
        if (!c || c.content === 'none' || c.content === 'normal' || c.display === 'none') continue;
        if (squareish(parseFloat(c.width), parseFloat(c.height))) out.push({ cs: c, around: lum(effBg(n)), glyph: false });
      }
    };
    if (el.tagName !== 'INPUT') { consider(el); Array.from(el.querySelectorAll('*')).slice(0, 12).forEach(consider); return out; }
    if (!hiddenNative) { consider(el); return out; }
    const label = (el.labels && el.labels[0]) || (el.closest && el.closest('label'));
    const sib = el.nextElementSibling;
    if (sib && sib.tagName !== 'INPUT') consider(sib);
    if (label) { consider(label); Array.from(label.querySelectorAll('*')).filter(d => d !== el && d !== sib).slice(0, 12).forEach(consider); }
    return out;
  };
  const judgeChoice = (el) => {
    if (el.disabled || el.getAttribute('aria-disabled') === 'true') return;
    const isInput = el.tagName === 'INPUT';
    const hiddenNative = isInput && (!isShown(el) || visuallyHidden(el, null));
    if (isInput && !hiddenNative && getComputedStyle(el).appearance !== 'none') return; // drawn by the browser
    const label = isInput ? ((el.labels && el.labels[0]) || (el.closest && el.closest('label'))) : null;
    if (hiddenNative && !(label && isShown(label)) && !(el.nextElementSibling && isShown(el.nextElementSibling))) return; // nothing on screen
    if (!isInput && !isShown(el)) return;
    const boxes = boxesFor(el, hiddenNative);
    const check = 'Check that the box (or circle) this control draws has an edge or fill with at least 3:1 contrast against the background, so it can be seen as a checkbox or radio.';
    if (!boxes.length) {
      addReview('choice-boundary-unmeasured', '1.4.11', 'Custom checkbox or radio: boundary not measurable', el, 'This custom control draws its own box, but Malimbe could not find a box-shaped element or pseudo-element to measure.', check);
      return;
    }
    let best = 1;
    for (const b of boxes) if (b.around !== null) best = Math.max(best, edgeContrast(b.cs, b.around));
    if (best >= 3) return;
    if (boxes.some(b => b.glyph)) {
      addReview('choice-boundary-unmeasured', '1.4.11', 'Custom checkbox or radio: drawn with an image or SVG', el, 'Its box is drawn with an image or SVG, whose colours cannot be read from styles (styled edges reach only ' + best.toFixed(2) + ':1).', check);
      return;
    }
    add('serious', 'non-text-contrast-choice', 'Checkbox or radio boundary must have 3:1 contrast', '1.4.11', el,
      'This custom ' + (el.getAttribute('role') || el.getAttribute('type') || 'control') + ' draws a box whose edge and fill reach at most ' + best.toFixed(2) + ':1 against the background, so it is hard to see.',
      'Give the box a border or fill with at least 3:1 contrast against the surrounding background (for example #767676 or darker on white).');
  };

  // Icon-only controls (1.4.11): a link or button with no visible text is
  // identified only by its graphic, so the graphic must reach 3:1. Nominated
  // here; nonText.ts measures the graphic from a screenshot.
  const ICON_CTRL = 'a[href],button,[role="button"],[role="link"],input[type="image"],summary';
  const hasGraphic = (el) => el.tagName === 'INPUT' || !!el.querySelector('svg,img,i,canvas,picture') ||
    getComputedStyle(el).backgroundImage !== 'none' ||
    ['::before', '::after'].some(w => { const c = getComputedStyle(el, w); return c.content && c.content !== 'none' && c.content !== 'normal'; });

  // Measure every target BEFORE the focus check below runs: el.focus() scrolls
  // the page, and getBoundingClientRect() is viewport-relative, so boxes taken
  // during that loop would sit at different scroll offsets and appear to
  // overlap. Per-line boxes are kept because a link wrapped over two lines has
  // a bounding box spanning everything between its fragments.
  // A closed menu often hides its items with opacity:0 on an ancestor; those
  // items are laid out but can't be seen or hit, so they are not targets.
  const transparent = (el) => {
    for (let n = el; n && n.nodeType === 1; n = parentOf(n)) {
      if (getComputedStyle(n).opacity === '0') return true;
    }
    return false;
  };
  const targets = [];
  for (const el of all) {
    if (!el.matches || !el.matches(FOCUS_SEL) || el.hasAttribute('disabled')) continue;
    let s; try { s = getComputedStyle(el); } catch { continue; }
    if (s.display === 'none' || s.visibility === 'hidden' || transparent(el)) continue;
    const r = el.getBoundingClientRect();
    if (!(r.width > 0 && r.height > 0)) continue;
    // Visually-hidden pattern (a 1×1 clipped skip link) or placed off-screen:
    // nothing a pointer user can see or hit until it takes focus.
    if ((r.width <= 1 && r.height <= 1) || r.right <= 0 || r.bottom <= 0) continue;
    const boxes = Array.from(el.getClientRects()).filter(b => b.width > 0 && b.height > 0);
    targets.push({ el, r, boxes: boxes.length ? boxes : [r] });
  }

  for (const el of all) {
    let cs; try { cs = getComputedStyle(el); } catch { continue; }
    if (cs.display === 'none' || cs.visibility === 'hidden') continue;

    // Contrast — only meaningful with real computed colors.
    const ownText = Array.from(el.childNodes).some(n => n.nodeType === 3 && n.textContent.trim());
    if (ownText) {
      const fg = lum(cs.color), bg = lum(effBg(el));
      if (fg !== null && bg !== null) {
        const r = ratio(fg, bg);
        const size = parseFloat(cs.fontSize) || 16;
        const bold = (parseInt(cs.fontWeight,10) || 400) >= 700;
        const min = (size >= 24 || (size >= 18.66 && bold)) ? 3 : 4.5;
        if (r < min) add('serious','contrast-computed','Text must meet minimum contrast','1.4.3',el,
          'Computed contrast ' + r.toFixed(2) + ':1 is below the ' + min + ':1 minimum.',
          'Adjust the foreground or background colour, ideally in design tokens.');
      }
    }

    if (isField(el)) {
      const r = el.getBoundingClientRect();
      const around = lum(outsideBg(el));
      if (r.width > 0 && r.height > 0 && around !== null) {
        let best = edgeContrast(cs, around);
        // Many designs draw the visible box on a wrapper that hugs the field
        // (a search form's border round a transparent input, seen on w3.org),
        // so an ancestor no more than FIELD_WRAP_PX taller counts as the edge.
        for (let n = parentOf(el), i = 0; best < 3 && n && n !== document.body && i < 4; n = parentOf(n), i++) {
          const nr = n.getBoundingClientRect();
          if (nr.height > r.height + FIELD_WRAP_PX) break;
          const nAround = lum(outsideBg(n));
          if (nAround !== null) best = Math.max(best, edgeContrast(getComputedStyle(n), nAround));
        }
        if (best < 3) add('serious','non-text-contrast-boundary','Form field boundary must have 3:1 contrast','1.4.11',el,
          'The field\\'s visible edge (border, fill or shadow ring) reaches at most ' + best.toFixed(2) + ':1 against the background around it (' + outsideBg(el) + '), so the field is hard to see as a field.',
          'Give the field a border, underline or fill with at least 3:1 contrast against the surrounding background (for example #767676 or darker on white).');
      }
    }

    if (el.matches && el.matches(CHOICE_SEL)) judgeChoice(el);

    if (el.matches && el.matches(ICON_CTRL) && !el.disabled && isShown(el)) {
      const r = el.getBoundingClientRect();
      if (r.width >= 8 && r.height >= 8 && !hasVisibleText(el) && hasGraphic(el)) {
        add('serious','non-text-contrast-icon','Icon-only control must have 3:1 contrast','1.4.11',el,
          'This control has no visible text, so its graphic is what identifies it',
          'Give the icon a colour with at least 3:1 contrast against the colour behind it, or add a visible text label.');
        nominate(iconNominees, 'icon', el);
      }
    }

    // Focus indicator — requires layout. An element collapsed to 0×0 (a closed
    // dropdown/disclosure panel's children, typically) isn't caught by the
    // display/visibility check above, but it isn't reachable or visible to a
    // real user either — skip it, same as display:none.
    if (el.matches && el.matches(FOCUS_SEL) && !el.hasAttribute('disabled')) {
      const r = el.getBoundingClientRect();
      if (r.width > 0 && r.height > 0) {
        try {
          const prev = document.activeElement;
          el.focus();
          // Focus did not land (behind an open modal dialog, inside an inert
          // region, or passed on to a child): its :focus styles never apply,
          // so judging them would report a missing indicator that is not missing.
          let act = document.activeElement;
          while (act && act.shadowRoot && act.shadowRoot.activeElement) act = act.shadowRoot.activeElement;
          if (act !== el) { if (prev && prev.focus) prev.focus(); continue; }
          // A focus ring that animates in (transition: outline 0 -> 3px) is still
          // 0 px wide at the instant of focus. Jump running transitions to their
          // end so the finished focus style is judged, not its first frame.
          if (el.getAnimations) for (const an of el.getAnimations()) { try { an.finish(); } catch {} }
          const f = getComputedStyle(el);
          const noOutline = f.outlineStyle === 'none' || parseFloat(f.outlineWidth) === 0;
          const noShadow = !f.boxShadow || f.boxShadow === 'none';
          // Nominated, not reported: the focused state may be drawn by a wrapper
          // (:focus-within), a pseudo-element or a fill change. nonText.ts
          // reports it only when screenshots show no visible change on focus.
          if (noOutline && noShadow) {
            add('serious','focus-visible-computed','Focus indicator must be visible','2.4.7',el,
              'No visible focus indicator when focused (no outline and no box-shadow)',
              'Provide a :focus-visible outline or ring with at least 3:1 contrast.');
            nominate(focusVisibleNominees, 'focusVisible', el);
          }
          // Focus indicator contrast (WCAG 1.4.11). Nominated here, confirmed
          // from before/after-focus screenshots in nonText.ts, because the
          // focused state is often shown another way too (a fill change, a
          // ring on a child element). Nominated: a solid outline under 3:1
          // against its background, an outline the colour of the element's
          // own focused fill (a highlight style), and a box-shadow-only ring.
          // Chromium's default 'auto' ring is two-tone and is not judged.
          if (!noOutline && noShadow && f.outlineStyle !== 'auto') {
            const outlineIsFill = f.outlineColor === f.backgroundColor;
            const against = parseFloat(f.outlineOffset) < 0 ? effBg(el) : outsideBg(el);
            const oc = lum(f.outlineColor), bg = lum(against);
            if (outlineIsFill || (oc !== null && bg !== null && ratio(oc, bg) < 3)) {
              add('serious','focus-indicator-contrast','Focus indicator must have 3:1 contrast','1.4.11',el,
                outlineIsFill
                  ? 'The focus outline is the same colour as the element\\'s focused fill (' + f.outlineColor + ')'
                  : 'The focus outline (' + f.outlineColor + ') reaches ' + ratio(oc, bg).toFixed(2) + ':1 against the background it is drawn on (' + against + ')',
                'Use a focus indicator with at least 3:1 contrast against the adjacent colours, for example a darker or thicker outline.');
              nominate(focusNominees, 'focus', el);
            }
          } else if (noOutline && !noShadow) {
            add('serious','focus-indicator-contrast','Focus indicator must have 3:1 contrast','1.4.11',el,
              'The focus indicator is a box-shadow (' + f.boxShadow.slice(0, 60) + ')',
              'Use a focus indicator with at least 3:1 contrast against the adjacent colours, for example a darker or thicker ring.');
            nominate(focusNominees, 'focus', el);
          }
          if (prev && prev.focus) prev.focus();
        } catch {}
      }
    }
  }

  // Target size (WCAG 2.5.8). An undersized target is reported only when
  // neither of the two exceptions that geometry can test applies:
  // - Inline: the target sits in a block of non-target text, so its size is
  //   set by the line height (a link in a sentence).
  // - Spacing: a 24px-diameter circle centred on the target meets no other
  //   target, and no other undersized target's circle.
  // The equivalent, user-agent-control and essential exceptions need human
  // judgment and are not applied.
  const small = (t) => t.r.width < 24 || t.r.height < 24;
  const inSentence = (el) => {
    if (getComputedStyle(el).display !== 'inline') return false;
    let b = el.parentElement;
    while (b && getComputedStyle(b).display === 'inline') b = b.parentElement;
    if (!b) return false;
    const w = document.createTreeWalker(b, NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode())) {
      if (!n.textContent.trim()) continue;
      const t = n.parentElement && n.parentElement.closest(FOCUS_SEL);
      if (t && b.contains(t)) continue;
      return true;
    }
    return false;
  };
  for (const a of targets) {
    if (!small(a) || inSentence(a.el)) continue;
    const cx = a.r.left + a.r.width / 2, cy = a.r.top + a.r.height / 2;
    let near = null;
    for (const b of targets) {
      if (b === a || b.el.contains(a.el) || a.el.contains(b.el)) continue;
      const hitsRect = b.boxes.some(q => Math.hypot(
        Math.max(q.left - cx, 0, cx - q.right), Math.max(q.top - cy, 0, cy - q.bottom)) < 12);
      const hitsCircle = small(b) &&
        Math.hypot(cx - (b.r.left + b.r.width / 2), cy - (b.r.top + b.r.height / 2)) < 24;
      if (hitsRect || hitsCircle) { near = b; break; }
    }
    // One decimal, so a 23.9px side is never printed as "24 (below 24)".
    if (!near) continue;
    const px = (v) => String(Math.floor(v * 10) / 10);
    const cls = String(near.el.getAttribute('class') || '').trim().split(' ')[0];
    add('moderate','target-size','Interactive target is too small','2.5.8',a.el,
      'Rendered target is ' + px(a.r.width) + '×' + px(a.r.height) +
        'px (below 24×24), and a 24px circle centred on it overlaps the neighbouring <' +
        near.el.tagName.toLowerCase() + (cls ? ' class="' + cls.slice(0, 30) + '"' : '') + '> target.',
      'Increase the hit area to at least 24×24 CSS pixels (padding counts), or space it so no other target is within that circle.');
  }

  // What the page contains, so the human-check list names only criteria
  // that apply (no captions question on a page with no media).
  const CONTROL = 'a,button,[role="button"],[role="link"]';
  const graphics = all.filter(e => e.matches && e.matches('img:not([alt=""]),svg[role="img"],canvas,[role="img"]') &&
    !(e.closest && e.closest(CONTROL)) && isShown(e)).length;
  const videos = all.filter(e => e.matches && e.matches('video') && isShown(e));
  const captionedVideoCount = videos.filter(video =>
    video.querySelector && video.querySelector('track[kind="captions"],track[kind="subtitles"]')).length;
  const videoControlsCount = videos.filter(video => video.hasAttribute && video.hasAttribute('controls')).length;
  const facts = {
    rendered: true,
    media: all.some(e => e.matches && (e.matches('video,audio') ||
      (e.tagName === 'IFRAME' && /youtube|vimeo|player|video|wistia|brightcove|kaltura/i.test(e.getAttribute('src') || '')))),
    forms: all.some(e => e.matches && e.matches('input:not([type="hidden"]),select,textarea') && isShown(e)),
    passwordField: all.some(e => e.matches && e.matches('input[type="password"]')),
    graphics,
    videoCount: videos.length,
    captionedVideoCount,
    videoControlsCount,
  };
  if (graphics) addReview('graphics-meaning', '1.4.11', 'Graphics: decide which carry meaning', null,
    graphics + ' image(s) or graphic(s) on this page are not inside a link or button.',
    'For each graphic needed to understand the content (a chart, a diagram, an icon that conveys information), check that its meaningful parts have 3:1 contrast against adjacent colours. Photos, logos and decorative images are exempt.');

  // Serialize the flattened tree so shadow content is auditable by static rules.
  const flatten = (node) => {
    if (node.nodeType === 3) return node.textContent;
    if (node.nodeType !== 1) return '';
    const tag = node.tagName.toLowerCase();
    if (tag === 'script' || tag === 'noscript') return '';
    // data-a11y-* attributes are this audit's own markers, not the page's.
    const attrs = Array.from(node.attributes).filter(a => !a.name.startsWith('data-a11y-')).map(a => ' ' + a.name + '="' + String(a.value).replace(/"/g,'&quot;') + '"').join('');
    const VOID = ['img','input','br','hr','meta','link','source','area','base','col','embed','track','wbr'];
    if (VOID.includes(tag)) return '<' + tag + attrs + '>';
    let inner = '';
    if (node.shadowRoot) inner += Array.from(node.shadowRoot.childNodes).map(flatten).join('');
    inner += Array.from(node.childNodes).map(flatten).join('');
    return '<' + tag + attrs + '>' + inner + '</' + tag + '>';
  };

  const html = '<html lang="' + (document.documentElement.getAttribute('lang') || '') + '">' +
    flatten(document.body) + '</html>';
  return { html, findings, reviews, focusNominees, focusVisibleNominees, iconNominees, facts };
})()`;
/** Run the main in-page pass on a rendered page. */
export async function runExtract(page) {
    return (await withTimeout(page.evaluate(EXTRACT), OP_TIMEOUT_MS, "evaluate"));
}
