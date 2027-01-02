/**
 * The parts of a DOCX that its tables are read from: an entry of the ZIP, its bytes as text, the
 * names of its elements whatever prefix the part gives Word's namespace, and what its named styles
 * say about striking and hiding text.
 */
import { inflateRawSync } from "node:zlib";
const MAX_DOCX_XML_BYTES = 50 * 1024 * 1024;
/** How much of a file is looked at to tell UTF-16 from UTF-8 when it has no byte order mark. */
const ENCODING_SAMPLE_BYTES = 4096;
/**
 * UTF-16 text in Latin letters, as markup is, has a NUL in every other byte, always on the same
 * side; UTF-8 text has none. This share of one side's bytes being NUL, and less on the other, is UTF-16.
 */
const UTF16_NUL_SHARE = 0.3;
function utf16Order(bytes) {
    if (bytes.length >= 2 && bytes[0] === 0xff && bytes[1] === 0xfe)
        return "little";
    if (bytes.length >= 2 && bytes[0] === 0xfe && bytes[1] === 0xff)
        return "big";
    const pairs = Math.floor(Math.min(bytes.length, ENCODING_SAMPLE_BYTES) / 2);
    let first = 0;
    let second = 0;
    for (let i = 0; i < pairs; i++) {
        if (bytes[2 * i] === 0)
            first += 1;
        if (bytes[2 * i + 1] === 0)
            second += 1;
    }
    const enough = Math.max(1, pairs * UTF16_NUL_SHARE);
    if (second >= enough && first < enough)
        return "little";
    if (first >= enough && second < enough)
        return "big";
    return undefined;
}
/** True when the bytes are UTF-16 by their byte order mark or their pattern of NUL bytes. */
export const isUtf16 = (bytes) => utf16Order(bytes) !== undefined;
/** A file's text: UTF-16 when its byte order mark or its pattern of NUL bytes says so, UTF-8 otherwise. */
export function decodedText(bytes) {
    const order = utf16Order(bytes);
    if (!order)
        return bytes.toString("utf8");
    const whole = bytes.subarray(0, bytes.length - (bytes.length % 2));
    const text = (order === "little" ? whole : Buffer.from(whole).swap16()).toString("utf16le");
    return text.charCodeAt(0) === 0xfeff ? text.slice(1) : text;
}
const unreadable = (wanted, cause) => new Error(`The DOCX is not a readable ZIP with ${wanted} in it.`, { cause });
/**
 * One entry of the ZIP, found through its central directory (writers may leave local sizes empty);
 * undefined when the directory has no entry of that name.
 */
export function zipEntryIfAny(zip, wanted) {
    const end = zip.lastIndexOf(Buffer.from([0x50, 0x4b, 0x05, 0x06]));
    if (end < 0 || end + 22 > zip.length)
        throw unreadable(wanted);
    let offset = zip.readUInt32LE(end + 16);
    for (let i = zip.readUInt16LE(end + 10); i > 0; i--) {
        if (offset + 46 > zip.length || zip.readUInt32LE(offset) !== 0x02014b50)
            throw unreadable(wanted);
        const nameLength = zip.readUInt16LE(offset + 28);
        if (zip.toString("utf8", offset + 46, offset + 46 + nameLength) === wanted) {
            const method = zip.readUInt16LE(offset + 10);
            const size = zip.readUInt32LE(offset + 20);
            const local = zip.readUInt32LE(offset + 42);
            if (local + 30 > zip.length)
                throw unreadable(wanted);
            const start = local + 30 + zip.readUInt16LE(local + 26) + zip.readUInt16LE(local + 28);
            const data = zip.subarray(start, start + size);
            if (method === 0)
                return data;
            if (method !== 8)
                throw new Error("The DOCX uses an unsupported ZIP compression method.");
            try {
                return inflateRawSync(data, { maxOutputLength: MAX_DOCX_XML_BYTES });
            }
            catch (e) {
                if (e.code === "ERR_BUFFER_TOO_LARGE") {
                    throw new Error(`The DOCX is too large: ${wanted} expands past ${MAX_DOCX_XML_BYTES / 1024 / 1024} MB.`, { cause: e });
                }
                throw unreadable(wanted, e);
            }
        }
        offset += 46 + nameLength + zip.readUInt16LE(offset + 30) + zip.readUInt16LE(offset + 32);
    }
    return undefined;
}
/** One entry of the ZIP; an error when it is not there. */
export function zipEntry(zip, wanted) {
    const entry = zipEntryIfAny(zip, wanted);
    if (!entry)
        throw unreadable(wanted);
    return entry;
}
/** A tag (closing slash, name, self-closing slash) or a run of text between tags. */
export const XML_TOKEN = /<(\/?)([\w:.-]+)(?![\w:.-])(?:"[^"<]*"|'[^'<]*'|[^'"<>])*?(\/?)>|([^<]+)/g;
/** WordprocessingML, as Word writes it and in its strict form. */
const WORD_NAMESPACES = ["http://schemas.openxmlformats.org/wordprocessingml/2006/main", "http://purl.oclc.org/ooxml/wordprocessingml/main"];
const COMPATIBILITY_NAMESPACE = "http://schemas.openxmlformats.org/markup-compatibility/2006";
const NAMESPACE_DECLARATION = /\sxmlns(?::([\w.-]+))?\s*=\s*["']([^"']*)["']/g;
/** The root element of the document part or of the styles part, and its prefix if it has one. */
const ROOT_ELEMENT = /<(?:([\w.-]+):)?(?:document|styles)[\s/>]/;
/** A part has a few dozen element names; past this many, names are worked out each time. */
const MAX_KNOWN_NAMES = 2000;
/**
 * Gives each element of a part its usual name ("w:tbl", "mc:Fallback") from the name the part
 * writes, by the prefixes the part itself binds to Word's namespace: "ns0:tbl", or "tbl" under a
 * default namespace. An element of any other namespace gets "". A part that does not declare Word's
 * namespace at all is read by the prefix of its root element.
 */
export function wordNames(xml) {
    const word = new Set();
    const compatibility = new Set();
    for (const [, prefix = "", uri] of xml.matchAll(NAMESPACE_DECLARATION)) {
        if (WORD_NAMESPACES.includes(uri))
            word.add(prefix);
        else if (uri === COMPATIBILITY_NAMESPACE)
            compatibility.add(prefix);
    }
    if (!word.size) {
        const root = ROOT_ELEMENT.exec(xml);
        word.add(root ? root[1] ?? "" : "w");
    }
    if (!compatibility.size)
        compatibility.add("mc");
    const known = new Map();
    return (tag) => {
        const seen = known.get(tag);
        if (seen !== undefined)
            return seen;
        const colon = tag.indexOf(":");
        const prefix = colon < 0 ? "" : tag.slice(0, colon);
        const local = tag.slice(colon + 1);
        const name = word.has(prefix) ? `w:${local}` : compatibility.has(prefix) ? `mc:${local}` : "";
        if (known.size < MAX_KNOWN_NAMES)
            known.set(tag, name);
        return name;
    };
}
/** Reads one attribute of a tag, whatever its prefix. */
const attribute = (name) => {
    const pattern = new RegExp(`\\s(?:[\\w.-]+:)?${name}\\s*=\\s*["']([^"']*)["']`);
    return (tag) => pattern.exec(tag)?.[1];
};
export const valueOf = attribute("val");
const styleIdOf = attribute("styleId");
const defaultOf = attribute("default");
const OFF = /^(?:0|false|off|none)$/i;
/** True for a toggle written bare (`<w:strike/>`) or switched on; false for `w:val="0"` or "false". */
export const isOn = (tag) => !OFF.test(valueOf(tag) ?? "1");
/**
 * A look with one more property read into it; the same look when the tag is not one that strikes or
 * hides. One that is on stays on: `w:strike` beside `w:dstrike w:val="0"` is still struck.
 */
export function toggled(look, tag, whole) {
    if (tag === "w:strike" || tag === "w:dstrike")
        return { ...look, struck: isOn(whole) || look.struck === true };
    if (tag === "w:vanish")
        return { ...look, hidden: isOn(whole) || look.hidden === true };
    return look;
}
export const NO_STYLES = { of: () => ({}), always: {} };
/** Word bases a style on a few others at most; a longer chain is not followed, and is taken to strike and hide. */
const MAX_STYLE_CHAIN = 50;
/**
 * What each named style says, through the styles it is based on: the nearest style that sets a
 * property decides it. A style's table parts (first row, banding) count for the whole style, which
 * is on the safe side.
 */
export function stylesOf(xml) {
    const name = wordNames(xml);
    const own = new Map();
    const defaultIds = [];
    let defaults = {};
    let inDefaults = false;
    let id;
    for (const [whole, closing, rawTag, selfClosing] of xml.matchAll(XML_TOKEN)) {
        const tag = rawTag ? name(rawTag) : "";
        if (tag === "w:style") {
            id = closing ? undefined : styleIdOf(whole);
            if (id !== undefined)
                own.set(id, {});
            if (id !== undefined && !OFF.test(defaultOf(whole) ?? "0"))
                defaultIds.push(id);
            if (selfClosing)
                id = undefined;
        }
        else if (tag === "w:docDefaults")
            inDefaults = !closing && !selfClosing;
        else if (closing)
            continue;
        else if (id !== undefined)
            own.set(id, tag === "w:basedOn" ? { ...own.get(id), basedOn: valueOf(whole) } : toggled(own.get(id) ?? {}, tag, whole));
        else if (inDefaults)
            defaults = toggled(defaults, tag, whole);
    }
    const resolved = new Map();
    const of = (styleId) => {
        if (styleId === undefined)
            return {};
        const known = resolved.get(styleId);
        if (known)
            return known;
        const look = {};
        const seen = new Set();
        for (let at = styleId; at !== undefined && !seen.has(at); at = own.get(at)?.basedOn) {
            if (seen.size >= MAX_STYLE_CHAIN)
                return { struck: true, hidden: true };
            seen.add(at);
            look.struck ??= own.get(at)?.struck;
            look.hidden ??= own.get(at)?.hidden;
        }
        resolved.set(styleId, look);
        return look;
    };
    const everywhere = [defaults, ...defaultIds.map(of)];
    return { of, always: { struck: everywhere.some((look) => look.struck), hidden: everywhere.some((look) => look.hidden) } };
}
const PACKAGE_RELATIONSHIPS = "_rels/.rels";
const USUAL_DOCUMENT_PART = "word/document.xml";
const USUAL_STYLES_PART = "word/styles.xml";
const RELATIONSHIP = /<(?:[\w.-]+:)?Relationship\s[^>]*>/g;
const TARGET = /\sTarget\s*=\s*["']([^"']*)["']/;
const EXTERNAL = /\sTargetMode\s*=\s*["']External["']/i;
/** A relationship's target as a path in the ZIP: relative to `folder` unless it starts with "/", with "." and ".." worked out. */
function partPath(folder, target) {
    const parts = [];
    for (const part of (target.startsWith("/") ? target : `${folder}${target}`).split("/")) {
        if (part === "..")
            parts.pop();
        else if (part && part !== ".")
            parts.push(part);
    }
    return parts.join("/");
}
/** The XML without its comments: what stands in one is not in the document. A comment that never ends takes the rest with it. */
function withoutComments(xml) {
    const kept = [];
    let from = 0;
    for (let at = xml.indexOf("<!--"); at >= 0; at = xml.indexOf("<!--", from)) {
        kept.push(xml.slice(from, at));
        const end = xml.indexOf("-->", at + 4);
        from = end < 0 ? xml.length : end + 3;
    }
    kept.push(xml.slice(from));
    return kept.join("");
}
/** The parts that a relationships part names for one kind of relationship, as paths in the ZIP. A target is relative to `folder`. */
function targetsOf(docx, relationshipsPath, kind, folder) {
    const part = zipEntryIfAny(docx, relationshipsPath);
    const ofKind = new RegExp(`\\sType\\s*=\\s*["'][^"']*/relationships/${kind}["']`);
    return [...(part ? decodedText(part).matchAll(RELATIONSHIP) : [])].flatMap(([relationship]) => {
        const target = ofKind.test(relationship) && !EXTERNAL.test(relationship) ? TARGET.exec(relationship)?.[1] : undefined;
        return target ? [partPath(folder, target)] : [];
    });
}
/**
 * The document part's text and the document's styles. The part is the one the package's
 * relationships name (Word for the web writes word/document2.xml), or word/document.xml; its styles
 * are the part its own relationships name, or word/styles.xml, or none when the file has neither.
 */
export function docxDocument(docx) {
    const named = targetsOf(docx, PACKAGE_RELATIONSHIPS, "officeDocument", "").find((path) => path !== USUAL_DOCUMENT_PART);
    const found = named ? zipEntryIfAny(docx, named) : undefined;
    const path = named && found ? named : USUAL_DOCUMENT_PART;
    const xml = withoutComments(decodedText(found ?? zipEntry(docx, USUAL_DOCUMENT_PART)));
    const folder = path.slice(0, path.lastIndexOf("/") + 1);
    const relationships = `${folder}_rels/${path.slice(folder.length)}.rels`;
    for (const stylesPath of [...targetsOf(docx, relationships, "styles", folder), USUAL_STYLES_PART]) {
        const part = zipEntryIfAny(docx, stylesPath);
        if (part)
            return { xml, styles: stylesOf(withoutComments(decodedText(part))) };
    }
    return { xml, styles: NO_STYLES };
}
