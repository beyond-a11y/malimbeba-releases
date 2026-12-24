/**
 * Audits of signed-in pages (owner, 2026-12-23; ROADMAP.md "Audits of signed-in pages").
 *
 * The person signs in themselves, in a visible Malimbe window opened on the site's sign-in page.
 * Malimbe never handles a password, and nothing signs in without someone at the PC. The window
 * uses a fresh, empty browser context (never the person's own Chrome profile), so the sign-in
 * lives only in that context's memory: Malimbe writes no session file, and no tool result or
 * report carries a cookie. The sign-in ends on request, after SIGNIN_IDLE_MS unused, when the
 * window is closed, or when Malimbe stops.
 *
 * While a tool runs signed in (runSignedIn), render.ts opens its pages in that context, keeps
 * the audited page on the signed-in site, collects the page's text for masking, and never falls
 * back to a signed-out fetch. Malimbe's own checks don't act on the page (the status-message
 * trigger click is refused; the toggle clicks only ever run on pasted markup). The page's own
 * requests are allowed (owner's choice): opening a page has its usual effects.
 *
 * Results are masked before they leave a signed-in tool (tool results go to the AI): page text,
 * e-mail addresses, phone numbers, amounts, long numbers, and IDs and queries in the site's own
 * page addresses. keepPageText (test accounts with dummy data) turns masking off.
 */
import { AsyncLocalStorage } from "node:async_hooks";
import { resolveBrowser, launchOptionsFrom, nodeTooOldReason, describeLaunchError, BROWSER_LAUNCH_TIMEOUT_MS } from "./browser.js";
import { isBlockedHost } from "./ssrfGuard.js";
import { withTimeout } from "./timeout.js";
export const SIGNIN_IDLE_MS = 15 * 60_000;
const SIGNIN_NAV_TIMEOUT_MS = 30_000;
const CLOSE_TIMEOUT_MS = 5_000;
/** Raised when a signed-in audit can't run; its message says what to do. */
export class SignInError extends Error {
}
let session = null;
const scope = new AsyncLocalStorage();
/** The signed-in scope of the running tool call, if it runs signed in. */
export function signedInScope() {
    return scope.getStore();
}
const SECOND_LEVEL = new Set(["co", "com", "org", "net", "gov", "ac", "edu", "ne", "or", "go", "gv", "nic", "ltd", "plc"]);
/** The site a host belongs to: its registrable domain, roughly (www.upwork.com → upwork.com). */
export function siteOf(hostname) {
    const h = hostname.toLowerCase().replace(/\.$/, "").replace(/^\[|\]$/g, "");
    if (/^[\d.]+$/.test(h) || h.includes(":") || !h.includes("."))
        return h;
    const labels = h.split(".");
    if (labels.length <= 2)
        return h;
    const tld = labels[labels.length - 1], sld = labels[labels.length - 2];
    const take = tld.length === 2 && SECOND_LEVEL.has(sld) ? 3 : 2;
    return labels.slice(-take).join(".");
}
/** True when url is on site (the site itself or one of its subdomains). */
export function onSite(url, site) {
    try {
        const h = new URL(url).hostname.toLowerCase().replace(/\.$/, "").replace(/^\[|\]$/g, "");
        return h === site || h.endsWith("." + site);
    }
    catch {
        return false;
    }
}
export function signInStatus() {
    if (!session)
        return { active: false };
    return {
        active: true,
        site: session.site,
        startedAt: new Date(session.startedAt).toISOString(),
        minutesUntilIdleEnd: Math.max(0, Math.ceil((session.lastUsed + SIGNIN_IDLE_MS - Date.now()) / 60_000)),
    };
}
function touch(s) {
    s.lastUsed = Date.now();
    if (s.timer)
        clearTimeout(s.timer);
    s.timer = setTimeout(() => {
        if (session === s && s.running === 0)
            void endSignIn();
        else if (session === s)
            touch(s);
    }, SIGNIN_IDLE_MS);
    s.timer.unref?.();
}
/**
 * Open the sign-in window on url. One site per sign-in: a sign-in already open is ended first.
 * headless is for Malimbe's own tests only; the tool always opens the window visible.
 */
// One start at a time: two at once each launched a window, and the first was never tracked again.
let starting = Promise.resolve();
/** Every sign-in browser still running, tracked or not (for tests and the stop handlers). */
const windows = new Set();
/** How many sign-in windows are open. */
export function openSignInWindows() {
    return windows.size;
}
export function startSignIn(url, opts = {}) {
    const run = starting.then(() => startSignInNow(url, opts));
    starting = run.catch(() => undefined);
    return run;
}
async function startSignInNow(url, opts) {
    let parsed;
    try {
        parsed = new URL(url);
    }
    catch {
        throw new SignInError(`Not a web address: ${url}. Give the site's sign-in page, starting with https://.`);
    }
    if (parsed.protocol !== "https:" && parsed.protocol !== "http:")
        throw new SignInError(`Only http(s) pages can be signed in to, not ${parsed.protocol}`);
    if (isBlockedHost(parsed.hostname))
        throw new SignInError(`${parsed.hostname} is blocked: Malimbe doesn't open cloud metadata or link-local addresses.`);
    const tooOld = nodeTooOldReason();
    if (tooOld)
        throw new SignInError(tooOld);
    const replaced = session ? session.site : undefined;
    if (session)
        await endSignIn();
    const pw = await import("playwright-core").catch((e) => {
        throw new SignInError(`The browser could not be loaded (${e?.message ?? "playwright-core missing"}). Run "malimbeba doctor".`);
    });
    const res = await resolveBrowser({ autoInstall: false });
    if (!res.usable)
        throw new SignInError(`No browser for the sign-in window. ${res.detail}`);
    let browser;
    try {
        browser = await pw.chromium.launch({ ...launchOptionsFrom(res), headless: opts.headless === true, timeout: BROWSER_LAUNCH_TIMEOUT_MS });
    }
    catch (e) {
        throw new SignInError(describeLaunchError(e));
    }
    windows.add(browser);
    browser.on("disconnected", () => windows.delete(browser));
    const context = await browser.newContext({ bypassCSP: true, viewport: { width: 1280, height: 900 } });
    await context.route("**/*", (route) => {
        let host = "";
        try {
            host = new URL(route.request().url()).hostname;
        }
        catch { /* not a URL: let the browser decide */ }
        if (host && isBlockedHost(host))
            return route.abort("blockedbyclient");
        return route.continue();
    });
    const s = { browser, context, site: siteOf(parsed.hostname), startedAt: Date.now(), lastUsed: Date.now(), running: 0 };
    session = s;
    browser.on("disconnected", () => { if (session === s) {
        if (s.timer)
            clearTimeout(s.timer);
        session = null;
    } });
    // Closing the window ends the sign-in. Audit tabs come and go; only when none is left and
    // no audit is running has the person closed it.
    context.on("page", (p) => p.on("close", () => {
        if (session === s && s.running === 0 && context.pages().length === 0)
            void endSignIn();
    }));
    touch(s);
    const page = await context.newPage();
    let note;
    try {
        await page.goto(parsed.toString(), { waitUntil: "domcontentloaded", timeout: SIGNIN_NAV_TIMEOUT_MS });
        await page.bringToFront().catch(() => undefined);
    }
    catch (e) {
        note = `The page didn't finish loading (${e?.message?.split("\n")[0] ?? "navigation failed"}); the window is open, so you can go to the sign-in page there.`;
    }
    return { site: s.site, url: parsed.toString(), ...(replaced ? { replaced } : {}), ...(note ? { note } : {}) };
}
/** Close the sign-in window; the sign-in goes with it. True when one was open. */
export async function endSignIn() {
    const s = session;
    session = null;
    if (!s)
        return false;
    if (s.timer)
        clearTimeout(s.timer);
    try {
        await withTimeout(s.context.close(), CLOSE_TIMEOUT_MS, "sign-in context close");
    }
    catch { /* closing the browser below takes the context with it */ }
    try {
        await withTimeout(s.browser.close(), CLOSE_TIMEOUT_MS, "sign-in browser close");
    }
    catch { /* already gone */ }
    windows.delete(s.browser);
    return true;
}
/** Run fn signed in: its pages open in the sign-in window's context. */
export async function runSignedIn(opts, fn) {
    const s = session;
    if (!s) {
        throw new SignInError("No signed-in window is open. Call a11y_signin with action \"start\" and the site's sign-in page, sign in in the window that opens, then run the audit again with signed_in: true.");
    }
    s.running++;
    touch(s);
    try {
        return await scope.run({ session: s, keepPageText: opts.keepPageText === true, pageTexts: new Set() }, fn);
    }
    finally {
        s.running--;
        touch(s);
        // The window was closed while the audit ran: the sign-in ends now.
        if (session === s && s.running === 0 && s.context.pages().length === 0)
            await endSignIn();
    }
}
/** Why url can't be audited signed in, or null when it can. */
export function signedInUrlProblem(url) {
    const sc = scope.getStore();
    if (!sc)
        return null;
    if (session !== sc.session)
        return "The sign-in ended while the audit was running. Sign in again with a11y_signin and run the audit again.";
    if (!onSite(url, sc.session.site))
        return `${url} is not on the signed-in site (${sc.session.site}); a sign-in covers one site. Not audited.`;
    return null;
}
/** A page in the sign-in window's context, for render.ts. */
export async function newSignedInPage() {
    const sc = scope.getStore();
    if (!sc || session !== sc.session)
        throw new SignInError("The sign-in ended. Sign in again with a11y_signin.");
    return sc.session.context.newPage();
}
const TEXT_SCRIPT = `(() => {
  const ATTRS = ['alt','title','aria-label','aria-description','aria-valuetext','aria-roledescription','placeholder','value','label','content'];
  const SKIP = new Set(['SCRIPT','STYLE','NOSCRIPT','TEMPLATE']);
  const out = new Set();
  const add = (v) => { const t = String(v || '').replace(/\\s+/g, ' ').trim(); if (t) out.add(t); };
  const walk = (root) => {
    const w = document.createTreeWalker(root, NodeFilter.SHOW_ELEMENT | NodeFilter.SHOW_TEXT);
    let n;
    while ((n = w.nextNode()) && out.size < 20000) {
      if (n.nodeType === 3) { if (!SKIP.has(n.parentNode && n.parentNode.nodeName)) add(n.nodeValue); continue; }
      const viewport = n.nodeName === 'META' && /viewport/i.test(n.getAttribute('name') || '');
      for (const a of ATTRS) if (n.hasAttribute(a) && !(viewport && a === 'content')) add(n.getAttribute(a));
      for (const a of n.getAttributeNames()) if (a.startsWith('data-')) add(n.getAttribute(a));
      if (n.shadowRoot) walk(n.shadowRoot);
    }
  };
  add(document.title);
  walk(document);
  return Array.from(out);
})()`;
/** Note the page's text, so the result can be masked. Signed-in pages only. */
export async function collectPageTexts(page) {
    const sc = scope.getStore();
    if (!sc)
        return;
    const texts = (await withTimeout(page.evaluate(TEXT_SCRIPT), 10_000, "page text").catch(() => []));
    for (const t of texts)
        addPageText(sc.pageTexts, t);
}
function addPageText(set, text) {
    if (text.length <= 300)
        set.add(text);
    // Long text is masked sentence by sentence, as results quote it in pieces.
    if (text.length > 60)
        for (const part of text.split(/(?<=[.!?])\s+|\s*\n\s*/))
            if (part.length >= 3 && part.length <= 300)
                set.add(part);
}
/** Fields that hold Malimbe's own values (rule IDs, criteria, digests), never page content. */
const OWN_FIELDS = new Set([
    "ruleId", "rule", "rules", "wcag", "en", "criterion", "criteria", "level", "impact", "severity", "engine", "engines",
    "reportDigest", "digest", "sha256", "auditId", "malimbebaVersion", "axeVersion", "browserVersion", "version",
    "renderMode", "mode", "helpUrl", "kind", "tier", "clause", "table", "edition", "policy",
]);
const URL_RE = /https?:\/\/[^\s"'<>()[\]`]+/g;
const LINK_ATTR_RE = /\b(href|src|action|formaction|poster|data)=(["'])([^"']*)\2/g;
const TEXT_ATTR_RE = /\b(alt|title|aria-label|aria-description|aria-valuetext|aria-roledescription|placeholder|value|label|data-[\w-]+)=(["'])([^"']*)\2/g;
const META_RE = /<meta\b[^>]*>/gi;
const TAG_TEXT_RE = /(<\/?[a-zA-Z][^<>]*>)([^<>\n`]+)(?=<|`|$)/gm;
const CODE_RE = /```[\s\S]*?```|`[^`\n]+`/g;
// A quoted piece of text, not an attribute value (role="button" stays).
const QUOTED_RE = /(?<!=)(["“])([^"”\n]{3,}?)(["”])/g;
const IDENT_RE = /[A-Za-z0-9][\w~-]{3,}/g;
const EMAIL_RE = /[\w.+-]+(?:@|%40)[\w-]+(?:\.[\w-]+)*\.[A-Za-z]{2,}\b/g;
const MONEY_RE = /(?:[$€£¥₹]|\b(?:USD|EUR|GBP|CAD|AUD)\s?)\s?\d[\d,]*(?:\.\d+)?/g;
const PHONE_RE = /\+?\(?\d[\d\s()-]{6,}\d/g;
const DATE_RE = /\b(?:19|20)\d{2}-\d{2}-\d{2}\b/;
const LONG_NUMBER_RE = /(?<![\p{L}\p{N}])\d{6,}(?![\p{L}\p{N}])/gu;
const VIEWPORT_RE = /width=device-width|(?:initial|maximum|minimum)-scale\s*=|user-scalable/i;
const PAGE_TEXT = "[page text]";
// Sites Malimbe itself links to (WCAG, axe-core's rule help, MDN): their addresses carry no page content.
const OWN_HOSTS = ["w3.org", "dequeuniversity.com", "developer.mozilla.org", "whatwg.org", "webaim.org", "a11yproject.com", "beyond-a11y.com"];
function escapeRe(s) {
    return s.replace(/[.*+?^${}()|[\]\\]/g, "\\$&");
}
/** Letters and digits only, lower case: "Priya Raman", "priya-raman" and "priyaRaman" all match. */
function squash(s) {
    return s.toLowerCase().replace(/[^\p{L}\p{N}]+/gu, "");
}
function ownHost(host) {
    const h = host.toLowerCase();
    return OWN_HOSTS.some((o) => h === o || h.endsWith("." + o));
}
function buildMasker(ctx) {
    const all = [...new Set([...ctx.pageTexts].map((t) => t.trim()).filter((t) => t && t !== PAGE_TEXT && !VIEWPORT_RE.test(t)))];
    // Single words are left out here: "Help" or "Search" on the page would mask Malimbe's own words.
    // They are still masked in markup, in quotes, and inside ids and paths.
    const wordy = all.filter((t) => t.length >= 3 && (/\s/.test(t) || /\d/.test(t))).sort((a, b) => b.length - a.length);
    const textRe = wordy.length ? new RegExp(`(?<![\\p{L}\\p{N}])(?:${wordy.map(escapeRe).join("|")})(?![\\p{L}\\p{N}])`, "gu") : null;
    // Names: short texts, and runs of capitalized words inside longer ones ("Priya Raman | Acme",
    // "Message from Priya Raman about…"), two and three words at a time.
    const phrases = all.filter((t) => { const w = t.split(/\s+/).length; return w >= 2 && w <= 4; });
    for (const t of all) {
        let run = [];
        for (const w of [...t.split(/\s+/), ""]) {
            if (/^\p{Lu}[\p{L}'’-]*$/u.test(w)) {
                run.push(w);
                continue;
            }
            for (let size = 2; size <= 3; size++)
                for (let i = 0; i + size <= run.length; i++)
                    phrases.push(run.slice(i, i + size).join(" "));
            run = [];
        }
    }
    const names = [...new Set(phrases.map(squash).filter((n) => n.length >= 7 && n.length <= 40))].slice(0, 3000);
    return { site: ctx.site, textRe, corpus: all.map(squash).join(""), names };
}
function hasName(s, m) {
    const q = squash(s);
    return q.length >= 7 && m.names.some((n) => q.includes(n));
}
/** A page address's path with IDs and names taken out: /freelancers/~01ab… → /freelancers/:id. */
function maskPath(path, m) {
    return path.split("/").map((seg) => {
        if (!seg)
            return seg;
        let d = seg;
        try {
            d = decodeURIComponent(seg);
        }
        catch { /* keep as is */ }
        if (/\d{4,}/.test(d) || d.startsWith("~") || d.includes("@") || (d.length >= 20 && /\d/.test(d) && /[a-z]/i.test(d)) || hasName(d, m))
            return ":id";
        return seg;
    }).join("/");
}
/** An address: the signed-in site's and other sites' lose queries, fragments, IDs and names; Malimbe's own links stay. */
function maskUrl(raw, m) {
    const trail = raw.match(/[.,;:!?]+$/)?.[0] ?? "";
    const url = trail ? raw.slice(0, -trail.length) : raw;
    try {
        const u = new URL(url);
        if (ownHost(u.hostname) && !onSite(url, m.site))
            return raw;
        return `${u.protocol}//${u.host}${maskPath(u.pathname, m)}${trail}`;
    }
    catch {
        return raw;
    }
}
/** Markup: text between tags, text attributes, relative addresses. The viewport tag stays (its finding needs it). */
function maskMarkup(s, m) {
    const kept = [];
    let out = s.replace(META_RE, (tag) => {
        if (/name=["']?viewport/i.test(tag)) {
            kept.push(tag);
            return `\u0000${kept.length - 1}\u0000`;
        }
        return tag.replace(/\bcontent=(["'])([^"']*)\1/i, (all, q, v) => (v.trim() ? `content=${q}${PAGE_TEXT}${q}` : all));
    });
    out = out.replace(LINK_ATTR_RE, (all, name, q, value) => {
        if (/^[a-z][a-z0-9+.-]*:/i.test(value))
            return all; // absolute: maskUrl has done it
        if (value.startsWith("#"))
            return hasName(value, m) ? `${name}=${q}#:id${q}` : all; // a link within the page
        return `${name}=${q}${maskPath(value.replace(/[?#].*$/, ""), m)}${q}`;
    });
    out = out.replace(TEXT_ATTR_RE, (all, name, q, value) => (value.trim() ? `${name}=${q}${PAGE_TEXT}${q}` : all));
    out = out.replace(TAG_TEXT_RE, (all, tag, text) => (/[\p{L}\p{N}]/u.test(text) ? `${tag}${PAGE_TEXT}` : all));
    return out.replace(/\u0000(\d+)\u0000/g, (_all, i) => kept[Number(i)] ?? "");
}
/** Fields that hold a piece of the page's markup. */
const MARKUP_FIELDS = new Set(["html", "snippet", "source", "outerHTML", "markup", "element"]);
/** Markup, not a sentence about it: '<a href="/x">Open</a>' is, "<html> element must have a lang attribute" isn't. */
function looksLikeMarkup(s) {
    const t = s.trim();
    return t.startsWith("<") && (t.includes("</") || /=\s*["']/.test(t));
}
function maskString(s, m, markup = false) {
    let out = s.replace(URL_RE, (raw) => maskUrl(raw, m));
    // Markup is masked where it is markup: a snippet field, or code in Markdown. Prose such as
    // "Add a <label> element", or an axe-core rule title, is Malimbe's own.
    out = markup || looksLikeMarkup(out) ? maskMarkup(out, m) : out.replace(CODE_RE, (code) => maskMarkup(code, m));
    // Before the whole-text pass, which would leave "[page text] Message from Pri" behind.
    out = out.replace(QUOTED_RE, (all, open, inner, close) => {
        if (/^[a-z_-]+$/.test(inner) || inner.startsWith("a11y_"))
            return all; // Malimbe's own values ("browser", "start")
        const q = squash(inner.replace(/(…|\.\.\.)\s*$/, ""));
        return q.length >= 3 && m.corpus.includes(q) ? `${open}${PAGE_TEXT}${close}` : all;
    });
    if (m.textRe)
        out = out.replace(m.textRe, PAGE_TEXT);
    out = out.replace(IDENT_RE, (tok) => (!tok.startsWith("a11y_") && hasName(tok, m) ? PAGE_TEXT : tok));
    out = out.replace(EMAIL_RE, "[email]").replace(MONEY_RE, "[amount]");
    out = out.replace(PHONE_RE, (all) => (!DATE_RE.test(all) && (all.match(/\d/g)?.length ?? 0) >= 9 ? "[number]" : all));
    out = out.replace(LONG_NUMBER_RE, "[number]");
    return out;
}
function maskDeep(value, m, markup = false) {
    if (typeof value === "string")
        return maskString(value, m, markup);
    if (Array.isArray(value))
        return value.map((v) => maskDeep(v, m, markup));
    if (value && typeof value === "object") {
        const out = {};
        for (const [k, v] of Object.entries(value))
            out[k] = OWN_FIELDS.has(k) ? v : maskDeep(v, m, MARKUP_FIELDS.has(k));
        return out;
    }
    return value;
}
/** Mask a result (a string or a JSON value) as a signed-in tool returns it. */
export function maskSignedInValue(value, ctx) {
    if (ctx.keepPageText)
        return value;
    return maskDeep(value, buildMasker(ctx));
}
/** Mask value with the running signed-in scope; unchanged outside one. */
export function maskForSignedIn(value) {
    const sc = scope.getStore();
    if (!sc)
        return value;
    return maskSignedInValue(value, { site: sc.session.site, pageTexts: sc.pageTexts, keepPageText: sc.keepPageText });
}
/** An MCP tool result, masked: text content (JSON or Markdown) and structuredContent. */
export function maskToolResult(result) {
    const sc = scope.getStore();
    if (!sc || sc.keepPageText)
        return result;
    const content = result.content?.map((c) => {
        if (c.type !== "text" || typeof c.text !== "string")
            return c;
        const t = c.text.trimStart();
        if (t.startsWith("{") || t.startsWith("[")) {
            try {
                return { ...c, text: JSON.stringify(maskForSignedIn(JSON.parse(c.text)), null, 2) };
            }
            catch { /* not JSON: mask as text */ }
        }
        return { ...c, text: maskForSignedIn(c.text) };
    });
    return {
        ...result,
        ...(content ? { content } : {}),
        ...(result.structuredContent !== undefined ? { structuredContent: maskForSignedIn(result.structuredContent) } : {}),
    };
}
