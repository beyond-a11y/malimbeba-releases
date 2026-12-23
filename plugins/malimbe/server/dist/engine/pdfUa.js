/**
 * PDF/UA-1 finishing for the PDFs Malimbe prints with Chrome's page.pdf({ tagged: true }).
 *
 * Chrome's tags are a good start but not PDF/UA-1: veraPDF 1.30.3 failed Malimbe's printed reports (2026-12-23) on
 *   7.1-3   page and box backgrounds painted outside any tag or Artifact;
 *   7.1-5   Strong and Em, which are not PDF 1.7 standard types, with no RoleMap;
 *   7.1-8   no XMP metadata (and with it 7.1-9 dc:title and the PDF/UA identification schema);
 *   7.2-20  list items holding content directly instead of in LBody;
 *   7.18.1-2, 7.18.5-2  link annotations with no Contents.
 * finishTaggedPdf repairs exactly those, and pdfUaProblems checks them from the file's own objects.
 *
 * What this cannot see: whether the tags, their order, alt text or link names are right for a reader. Those are
 * veraPDF's limits too (its PDF/UA rules are the machine-checkable part of Matterhorn); a person still has to read
 * the result with a screen reader.
 */
import { PDFArray, PDFDict, PDFDocument, PDFHexString, PDFName, PDFRawStream, PDFRef, PDFStream, PDFString, decodePDFRawStream, } from "pdf-lib";
/** ISO 32000-1 (PDF 1.7) 14.8.4 standard structure types. PDF/UA-1 7.1-5 needs every other type role-mapped to one. */
const STANDARD_TYPES = new Set([
    "Document", "Part", "Art", "Sect", "Div", "BlockQuote", "Caption", "TOC", "TOCI", "Index", "NonStruct", "Private",
    "P", "H", "H1", "H2", "H3", "H4", "H5", "H6", "L", "LI", "Lbl", "LBody", "Table", "TR", "TH", "TD", "THead", "TBody",
    "TFoot", "Span", "Quote", "Note", "Reference", "BibEntry", "Code", "Link", "Annot", "Ruby", "RB", "RT", "RP",
    "Warichu", "WT", "WP", "Figure", "Formula", "Form",
]);
/** Chrome's non-standard types and their nearest standard type. Anything else maps to NonStruct (keeps its content). */
const ROLE_FOR = {
    Strong: "Span", Em: "Span", B: "Span", I: "Span", U: "Span", S: "Span", Mark: "Span", Sub: "Span", Sup: "Span",
    Small: "Span", Abbr: "Span", Cite: "Span", Kbd: "Code", Samp: "Code", Var: "Span", Time: "Span", Del: "Span", Ins: "Span",
    Aside: "Div", Section: "Sect", Article: "Art", Header: "Div", Footer: "Div", Nav: "Div", Main: "Div", Title: "P",
};
const N = (n) => PDFName.of(n);
const nameOf = (o) => (o instanceof PDFName ? o.decodeText() : undefined);
const textOf = (o) => o instanceof PDFString || o instanceof PDFHexString ? o.decodeText() : undefined;
function asArray(doc, o) {
    const v = o instanceof PDFRef ? doc.context.lookup(o) : o;
    if (v === undefined)
        return [];
    return v instanceof PDFArray ? v.asArray() : [o];
}
function deref(doc, o) {
    return o instanceof PDFRef ? doc.context.lookup(o) : o;
}
/** Every structure element below the root, with the ref it is stored under (Chrome stores each as an indirect object). */
function structElems(doc) {
    const root = doc.catalog.lookupMaybe(N("StructTreeRoot"), PDFDict);
    if (!root)
        return [];
    const out = [];
    const seen = new Set();
    const walk = (o) => {
        const d = deref(doc, o);
        if (!(d instanceof PDFDict) || seen.has(d) || !d.has(N("S")))
            return;
        seen.add(d);
        out.push({ ref: o instanceof PDFRef ? o : undefined, dict: d });
        for (const k of asArray(doc, d.get(N("K"))))
            walk(k);
    };
    for (const k of asArray(doc, root.get(N("K"))))
        walk(k);
    return out;
}
function roleMap(doc) {
    return doc.catalog.lookupMaybe(N("StructTreeRoot"), PDFDict)?.lookupMaybe(N("RoleMap"), PDFDict);
}
/** The standard type a structure type resolves to through the RoleMap, or undefined when it never reaches one. */
function resolvedType(type, map) {
    let t = type;
    for (let i = 0; i < 16 && t !== undefined; i++) {
        if (STANDARD_TYPES.has(t))
            return t;
        t = nameOf(map?.get(N(t)));
    }
    return undefined;
}
/** Counts of each structure type, as written (before the RoleMap). */
export async function structureCounts(bytes) {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const counts = {};
    for (const { dict } of structElems(doc)) {
        const s = nameOf(dict.get(N("S"))) ?? "?";
        counts[s] = (counts[s] ?? 0) + 1;
    }
    return counts;
}
/** The decoded content of a page, all its content streams joined (ISO 32000-1 7.8.2: an array is one stream). */
function pageContent(doc, pageDict) {
    const parts = [];
    for (const s of asArray(doc, pageDict.get(N("Contents")))) {
        const stream = deref(doc, s);
        if (stream instanceof PDFRawStream)
            parts.push(Buffer.from(decodePDFRawStream(stream).decode()).toString("latin1"));
        else if (stream instanceof PDFStream)
            parts.push(Buffer.from(stream.getContents()).toString("latin1"));
    }
    return parts.join("\n");
}
const WHITE = new Set([0x00, 0x09, 0x0a, 0x0c, 0x0d, 0x20]);
const DELIM = new Set([...'()<>[]{}/%'].map((c) => c.charCodeAt(0)));
/** Split a content stream into operations, keeping byte offsets so the stream can be edited without re-writing it. */
export function contentOps(src) {
    const ops = [];
    let operands = [];
    let opStart = -1;
    let i = 0;
    const n = src.length;
    const code = (j) => src.charCodeAt(j);
    while (i < n) {
        const c = code(i);
        if (WHITE.has(c)) {
            i++;
            continue;
        }
        if (c === 0x25) {
            while (i < n && code(i) !== 0x0a && code(i) !== 0x0d)
                i++;
            continue;
        } // % comment
        const tokStart = i;
        if (c === 0x28) { // ( string ), nested, with escapes
            let depth = 0;
            for (; i < n; i++) {
                const d = code(i);
                if (d === 0x5c) {
                    i++;
                    continue;
                }
                if (d === 0x28)
                    depth++;
                else if (d === 0x29 && --depth === 0) {
                    i++;
                    break;
                }
            }
        }
        else if (c === 0x3c && code(i + 1) === 0x3c) { // << dict >>: skip to the matching >>
            let depth = 0;
            while (i < n) {
                if (code(i) === 0x3c && code(i + 1) === 0x3c) {
                    depth++;
                    i += 2;
                    continue;
                }
                if (code(i) === 0x3e && code(i + 1) === 0x3e) {
                    depth--;
                    i += 2;
                    if (depth === 0)
                        break;
                    continue;
                }
                if (code(i) === 0x28) { // a string inside the dict
                    let sd = 0;
                    for (; i < n; i++) {
                        const d = code(i);
                        if (d === 0x5c) {
                            i++;
                            continue;
                        }
                        if (d === 0x28)
                            sd++;
                        else if (d === 0x29 && --sd === 0) {
                            i++;
                            break;
                        }
                    }
                    continue;
                }
                i++;
            }
        }
        else if (c === 0x3c) { // <hex>
            while (i < n && code(i) !== 0x3e)
                i++;
            i++;
        }
        else if (c === 0x5b || c === 0x5d || c === 0x7b || c === 0x7d) { // [ ] { } as their own tokens
            i++;
        }
        else if (c === 0x2f) { // /Name
            i++;
            while (i < n && !WHITE.has(code(i)) && !DELIM.has(code(i)))
                i++;
        }
        else {
            while (i < n && !WHITE.has(code(i)) && !DELIM.has(code(i)))
                i++;
            if (i === tokStart)
                i++; // a stray delimiter such as ")" or ">"
            const tok = src.slice(tokStart, i);
            const isOperand = /^[+-]?(\d+\.?\d*|\.\d+)$/.test(tok) || tok === "true" || tok === "false" || tok === "null";
            if (!isOperand) {
                let end = i;
                if (tok === "ID") { // inline image data runs to whitespace + EI + whitespace/end
                    const m = /\sEI(?=[\s]|$)/g;
                    m.lastIndex = i + 1;
                    const hit = m.exec(src);
                    end = hit ? hit.index + hit[0].length : n;
                    i = end;
                    // BI ... ID data EI is one painting operation: fold it into the BI that opened it.
                    const bi = ops.length && ops[ops.length - 1].op === "BI" ? ops.pop() : undefined;
                    ops.push({ op: "EI", start: bi ? bi.start : opStart >= 0 ? opStart : tokStart, end, operands: [] });
                    operands = [];
                    opStart = -1;
                    continue;
                }
                ops.push({ op: tok, start: opStart >= 0 ? opStart : tokStart, end, operands });
                operands = [];
                opStart = -1;
                continue;
            }
        }
        if (opStart < 0)
            opStart = tokStart;
        operands.push(src.slice(tokStart, i));
    }
    return ops;
}
const PATH_BUILD = new Set(["m", "l", "c", "v", "y", "h", "re"]);
const PATH_PAINT = new Set(["S", "s", "f", "F", "f*", "B", "B*", "b", "b*"]);
const SHOW = new Set(["Tj", "TJ", "'", '"']);
/** The [start, end) spans of painting done outside any marked-content sequence (PDF/UA-1 7.1-3). */
export function untaggedPaint(src) {
    const spans = [];
    let depth = 0;
    let pathStart = -1;
    for (const o of contentOps(src)) {
        if (o.op === "BDC" || o.op === "BMC") {
            depth++;
            continue;
        }
        if (o.op === "EMC") {
            depth = Math.max(0, depth - 1);
            continue;
        }
        if (depth > 0) {
            pathStart = -1;
            continue;
        }
        if (PATH_BUILD.has(o.op)) {
            if (pathStart < 0)
                pathStart = o.start;
            continue;
        }
        if (o.op === "n") {
            pathStart = -1;
            continue;
        } // a clipping path paints nothing
        if (PATH_PAINT.has(o.op)) {
            spans.push([pathStart >= 0 ? pathStart : o.start, o.end]);
            pathStart = -1;
            continue;
        }
        if (o.op === "W" || o.op === "W*")
            continue;
        if (SHOW.has(o.op) || o.op === "Do" || o.op === "sh" || o.op === "EI")
            spans.push([o.start, o.end]);
    }
    return spans;
}
// ---- The check ----
/** The PDF/UA-1 rules Chrome's tagged PDF failed, checked from the file's own objects. Empty when none is broken. */
export async function pdfUaProblems(bytes) {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    const problems = [];
    const add = (rule, detail) => problems.push({ rule, detail });
    doc.getPages().forEach((page, i) => {
        const spans = untaggedPaint(pageContent(doc, page.node));
        if (spans.length)
            add("7.1-3", `page ${i + 1}: ${spans.length} painting operation(s) neither tagged nor marked as Artifact`);
    });
    const map = roleMap(doc);
    const unmapped = new Set();
    const elems = structElems(doc);
    if (!elems.length)
        add("7.1-1", "no structure tree");
    for (const { dict } of elems) {
        const s = nameOf(dict.get(N("S")));
        if (s && !resolvedType(s, map))
            unmapped.add(s);
    }
    for (const s of unmapped)
        add("7.1-5", `structure type ${s} is not mapped to a standard type`);
    const meta = deref(doc, doc.catalog.get(N("Metadata")));
    if (!(meta instanceof PDFStream) || nameOf(meta.dict.get(N("Type"))) !== "Metadata" || nameOf(meta.dict.get(N("Subtype"))) !== "XML") {
        add("7.1-8", "the catalog has no XMP metadata stream");
    }
    else {
        const xmp = Buffer.from(meta instanceof PDFRawStream ? decodePDFRawStream(meta).decode() : meta.getContents()).toString("utf8");
        if (!/<pdfuaid:part>1<\/pdfuaid:part>/.test(xmp))
            add("5-1", "the XMP does not identify the file as PDF/UA-1");
        if (!/<dc:title>[\s\S]*?<rdf:li[^>]*>[^<]+<\/rdf:li>/.test(xmp))
            add("7.1-9", "the XMP has no dc:title");
    }
    if (!textOf(doc.catalog.get(N("Lang")))?.trim())
        add("7.2-3", "the catalog has no Lang");
    const prefs = doc.catalog.lookupMaybe(N("ViewerPreferences"), PDFDict);
    if (prefs?.get(N("DisplayDocTitle"))?.toString() !== "true")
        add("7.1-10", "ViewerPreferences has no DisplayDocTitle true");
    for (const { dict } of elems) {
        if (nameOf(dict.get(N("S"))) !== "LI")
            continue;
        const stray = asArray(doc, dict.get(N("K"))).filter((k) => {
            const d = deref(doc, k);
            const s = d instanceof PDFDict ? resolvedType(nameOf(d.get(N("S"))) ?? "", map) : undefined;
            return s !== "Lbl" && s !== "LBody";
        });
        if (stray.length) {
            add("7.2-20", `a list item holds ${stray.length} kid(s) outside Lbl and LBody`);
            break;
        }
    }
    doc.getPages().forEach((page, i) => {
        const annots = asArray(doc, page.node.get(N("Annots")));
        let unnamed = 0;
        for (const a of annots) {
            const d = deref(doc, a);
            if (!(d instanceof PDFDict) || nameOf(d.get(N("Subtype"))) !== "Link")
                continue;
            if (!textOf(d.get(N("Contents")))?.trim())
                unnamed++;
        }
        if (unnamed)
            add("7.18.5-2", `page ${i + 1}: ${unnamed} link(s) with no Contents`);
        if (annots.length && nameOf(page.node.get(N("Tabs"))) !== "S")
            add("7.18.3-1", `page ${i + 1} has annotations but no /Tabs /S`);
    });
    return problems;
}
/** Make Chrome's tagged PDF meet the PDF/UA-1 rules it fails. Running it again on its own output changes nothing that matters. */
export async function finishTaggedPdf(bytes, opts = {}) {
    const doc = await PDFDocument.load(bytes, { updateMetadata: false });
    markUntaggedPaintAsArtifact(doc);
    addRoleMap(doc);
    wrapListItemBodies(doc);
    nameLinks(doc, opts.links ?? []);
    addXmp(doc, opts);
    return doc.save({ useObjectStreams: false, updateFieldAppearances: false });
}
/** 7.1-3: wrap each painting operation done outside any tag in /Artifact BMC ... EMC (backgrounds, box fills). */
function markUntaggedPaintAsArtifact(doc) {
    for (const page of doc.getPages()) {
        const src = pageContent(doc, page.node);
        const spans = untaggedPaint(src);
        if (!spans.length)
            continue;
        let out = "";
        let at = 0;
        for (const [s, e] of spans) {
            out += src.slice(at, s) + "/Artifact BMC\n" + src.slice(s, e) + "\nEMC";
            at = e;
        }
        out += src.slice(at);
        const stream = doc.context.flateStream(Buffer.from(out, "latin1"));
        page.node.set(N("Contents"), doc.context.register(stream));
    }
}
/** 7.1-5: map every non-standard structure type to its nearest standard one, keeping any mapping already there. */
function addRoleMap(doc) {
    const root = doc.catalog.lookupMaybe(N("StructTreeRoot"), PDFDict);
    if (!root)
        return;
    let map = roleMap(doc);
    for (const { dict } of structElems(doc)) {
        const s = nameOf(dict.get(N("S")));
        if (!s || resolvedType(s, map))
            continue;
        if (!map) {
            map = doc.context.obj({});
            root.set(N("RoleMap"), map);
        }
        map.set(N(s), N(ROLE_FOR[s] ?? "NonStruct"));
    }
}
/** 7.2-20: an LI holds only Lbl and LBody, so the rest of its kids move into a new LBody. */
function wrapListItemBodies(doc) {
    const map = roleMap(doc);
    const moved = new Map(); // LI ref -> its new LBody ref
    for (const { ref, dict } of structElems(doc)) {
        if (nameOf(dict.get(N("S"))) !== "LI" || !ref)
            continue;
        const kids = asArray(doc, dict.get(N("K")));
        const typeOf = (k) => {
            const d = deref(doc, k);
            return d instanceof PDFDict && d.has(N("S")) ? resolvedType(nameOf(d.get(N("S"))) ?? "", map) : undefined;
        };
        const keep = kids.filter((k) => typeOf(k) === "Lbl" || typeOf(k) === "LBody");
        const rest = kids.filter((k) => typeOf(k) !== "Lbl" && typeOf(k) !== "LBody");
        if (!rest.length)
            continue;
        const body = doc.context.obj({ Type: "StructElem", S: "LBody", P: ref, K: rest });
        const pg = dict.get(N("Pg"));
        if (pg)
            body.set(N("Pg"), pg);
        const bodyRef = doc.context.register(body);
        for (const k of rest) {
            const d = deref(doc, k);
            if (d instanceof PDFDict && d.has(N("S")))
                d.set(N("P"), bodyRef);
        }
        dict.set(N("K"), doc.context.obj([...keep, bodyRef]));
        moved.set(ref.toString(), bodyRef);
    }
    if (!moved.size)
        return;
    // The marked content and annotations the LI owned directly now belong to its LBody: say so in the ParentTree.
    const tree = doc.catalog.lookupMaybe(N("StructTreeRoot"), PDFDict)?.lookupMaybe(N("ParentTree"), PDFDict);
    const swap = (o) => (o instanceof PDFRef ? moved.get(o.toString()) : undefined);
    const visit = (node) => {
        const nums = node.lookupMaybe(N("Nums"), PDFArray);
        for (let i = 1; nums && i < nums.size(); i += 2) {
            const raw = nums.get(i);
            const replaced = swap(raw);
            if (replaced) {
                nums.set(i, replaced);
                continue;
            }
            const arr = deref(doc, raw);
            if (arr instanceof PDFArray)
                for (let j = 0; j < arr.size(); j++) {
                    const r = swap(arr.get(j));
                    if (r)
                        arr.set(j, r);
                }
        }
        const kids = node.lookupMaybe(N("Kids"), PDFArray);
        for (let i = 0; kids && i < kids.size(); i++) {
            const k = deref(doc, kids.get(i));
            if (k instanceof PDFDict)
                visit(k);
        }
    };
    if (tree)
        visit(tree);
}
/** 7.18.5-2, 7.18.1-2, 7.18.3-1: each link annotation says where it goes, from the link's own text when known. */
function nameLinks(doc, links) {
    const byHref = new Map();
    for (const l of links)
        if (l.name.trim() && !byHref.has(l.href))
            byHref.set(l.href, l.name.trim());
    for (const page of doc.getPages()) {
        const annots = asArray(doc, page.node.get(N("Annots")));
        if (!annots.length)
            continue;
        if (nameOf(page.node.get(N("Tabs"))) !== "S")
            page.node.set(N("Tabs"), N("S"));
        for (const a of annots) {
            const d = deref(doc, a);
            if (!(d instanceof PDFDict) || nameOf(d.get(N("Subtype"))) !== "Link" || textOf(d.get(N("Contents")))?.trim())
                continue;
            const action = d.lookupMaybe(N("A"), PDFDict);
            const uri = textOf(action?.get(N("URI")));
            const dest = d.get(N("Dest")) ?? action?.get(N("D"));
            const destName = nameOf(dest) ?? textOf(dest);
            const name = uri !== undefined
                ? byHref.get(uri) ?? `Link to ${uri}`
                : (destName !== undefined && byHref.get(`#${destName}`)) || "Link to a place in this document";
            d.set(N("Contents"), PDFHexString.fromText(name));
        }
    }
}
const xmlEscape = (s) => s.replace(/&/g, "&amp;").replace(/</g, "&lt;").replace(/>/g, "&gt;").replace(/"/g, "&quot;");
/** 7.1-8, 7.1-9, 5-1: XMP with the title, the language and the PDF/UA-1 identification. */
function addXmp(doc, opts) {
    const info = deref(doc, doc.context.trailerInfo.Info);
    const infoDict = info instanceof PDFDict ? info : undefined;
    const title = (textOf(infoDict?.get(N("Title"))) ?? opts.title ?? "").trim() || "Untitled";
    const lang = (textOf(doc.catalog.get(N("Lang"))) ?? opts.lang ?? "").trim() || "en";
    if (!textOf(doc.catalog.get(N("Lang"))))
        doc.catalog.set(N("Lang"), PDFString.of(lang));
    if (infoDict && !textOf(infoDict.get(N("Title"))))
        infoDict.set(N("Title"), PDFHexString.fromText(title));
    const prefs = doc.catalog.lookupMaybe(N("ViewerPreferences"), PDFDict);
    if (prefs)
        prefs.set(N("DisplayDocTitle"), doc.context.obj(true));
    else
        doc.catalog.set(N("ViewerPreferences"), doc.context.obj({ DisplayDocTitle: true }));
    const producer = textOf(infoDict?.get(N("Producer")));
    const xmp = [
        '<?xpacket begin="\uFEFF" id="W5M0MpCehiHzreSzNTczkc9d"?>',
        '<x:xmpmeta xmlns:x="adobe:ns:meta/">',
        ' <rdf:RDF xmlns:rdf="http://www.w3.org/1999/02/22-rdf-syntax-ns#">',
        '  <rdf:Description rdf:about=""',
        '    xmlns:dc="http://purl.org/dc/elements/1.1/"',
        '    xmlns:pdf="http://ns.adobe.com/pdf/1.3/"',
        '    xmlns:pdfuaid="http://www.aiim.org/pdfua/ns/id/">',
        '   <dc:format>application/pdf</dc:format>',
        `   <dc:title><rdf:Alt><rdf:li xml:lang="x-default">${xmlEscape(title)}</rdf:li></rdf:Alt></dc:title>`,
        `   <dc:language><rdf:Bag><rdf:li>${xmlEscape(lang)}</rdf:li></rdf:Bag></dc:language>`,
        ...(producer ? [`   <pdf:Producer>${xmlEscape(producer)}</pdf:Producer>`] : []),
        '   <pdfuaid:part>1</pdfuaid:part>',
        '  </rdf:Description>',
        ' </rdf:RDF>',
        '</x:xmpmeta>',
        '<?xpacket end="w"?>',
    ].join("\n");
    const stream = doc.context.stream(Buffer.from(xmp, "utf8"), { Type: "Metadata", Subtype: "XML" });
    doc.catalog.set(N("Metadata"), doc.context.register(stream));
}
