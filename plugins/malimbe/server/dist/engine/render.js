import { resolveBrowser, launchOptionsFrom, nodeTooOldReason, describeLaunchError, BROWSER_LAUNCH_TIMEOUT_MS } from "./browser.js";
import { assertRedirectChainAllowed, isBlockedHost } from "./ssrfGuard.js";
import { signedInScope, signedInUrlProblem, newSignedInPage, collectPageTexts, onSite, endSignIn } from "./signin.js";
import { withTimeout } from "./timeout.js";
import { runRuntimeChecks } from "./runtimeChecks.js";
import { runAxeForRender } from "./axeFindings.js";
export { withTimeout };
import { collectStackEvidence } from "./stack.js";
import { finishTaggedPdf } from "./pdfUa.js";
import { writeFileSync } from "node:fs";
const OP_TIMEOUT_MS = 15_000;
const LOAD_GRACE_MS = 15_000;
/** A browser error as one plain sentence: no terminal colour codes, no call log. */
export function plainMessage(e) {
    const message = e?.message;
    if (!message)
        return "navigation failed";
    return message.replace(/\u001b\[[0-9;]*m/g, "").split(/\n?Call log:/)[0].trim();
}
const IDLE_CAP_MS = 10_000;
/**
 * Open an audit page. bypassCSP: axe-core is injected as an inline script, and
 * a strict Content-Security-Policy blocked it outright (seen on 8 of 865 pages
 * in a 2026-11-17 crawl, so those pages could not be audited at all). The page
 * runs in Malimbe's own headless session behind the SSRF route guard; relaxing
 * the site's CSP there changes nothing a visitor sees.
 */
async function openPage(browser) {
    return withTimeout(browser.newPage({ bypassCSP: true }), OP_TIMEOUT_MS, "newPage");
}
/**
 * Navigate, then give the full "load" event a bounded grace period. Some sites
 * never fire "load" (long-polling, endless trackers); waiting on it failed the
 * whole audit (6 of 865 pages, same crawl) even though the page had rendered.
 */
async function navigate(page, url, timeoutMs, settle = true) {
    const response = await page.goto(url, { waitUntil: "domcontentloaded", timeout: timeoutMs });
    await page.waitForLoadState("load", { timeout: LOAD_GRACE_MS }).catch(() => { });
    // Callers that must watch what happens right after load (status-message
    // observation) skip the idle wait, or the changes happen before they look.
    if (!settle)
        return response;
    // Overlays and other widgets are often injected after "load" (consent
    // managers, tag managers, deferred app embeds). Detection at "load" missed
    // accessiBe on juliecare.co and UserWay on viome.com (2026-11-18); both
    // appeared within this window. Pages that go idle sooner aren't slowed.
    await page.waitForLoadState("networkidle", { timeout: IDLE_CAP_MS }).catch(() => { });
    return response;
}
/** True when the browser ended up on a different site than requested (www. ignored). */
export function offSiteHost(requested, landed) {
    if (!landed)
        return null;
    try {
        const bare = (h) => h.toLowerCase().replace(/^www\./, "");
        const a = bare(new URL(requested).hostname), b = bare(new URL(landed).hostname);
        return a === b || b.endsWith("." + a) || a.endsWith("." + b) ? null : b;
    }
    catch {
        return null;
    }
}
const CLOSE_TIMEOUT_MS = 5_000;
/**
 * Abort any request the page makes to a blocked host — the initial
 * navigation URL and sub-resources (an <img src>, a fetch() the page's own
 * JS makes) the audited page's content requests directly.
 *
 * Does NOT cover a redirect the browser follows mid-navigation: confirmed
 * live that Chromium doesn't re-invoke Playwright's route handler for a
 * server-side redirect hop during a top-level navigation, so this alone
 * would let a same-origin-looking page that 302s to a blocked host sail
 * straight through. That gap is closed separately, before this function
 * ever runs — see assertRedirectChainAllowed()'s doc comment in
 * ssrfGuard.ts for the full investigation and why it has to live there
 * instead of here.
 */
async function guardPage(page) {
    // Signed in, the page itself must stay on the signed-in site: its scripts run as the person.
    const site = signedInScope()?.session.site;
    await page.route("**/*", (route) => {
        let host;
        try {
            host = new URL(route.request().url()).hostname;
        }
        catch {
            route.continue();
            return;
        }
        if (isBlockedHost(host)) {
            route.abort("blockedbyclient");
            return;
        }
        if (site) {
            const req = route.request();
            if (req.isNavigationRequest() && req.frame() === page.mainFrame() && !onSite(req.url(), site)) {
                route.abort("blockedbyclient");
                return;
            }
        }
        route.continue();
    });
    if (site) {
        // route() sees only the first address of a redirect chain. A server redirect to another
        // site shows up here as a new request: close the page before that site's page can run.
        page.on("request", (req) => {
            if (req.isNavigationRequest() && req.frame() === page.mainFrame() && !onSite(req.url(), site)) {
                page.__leftSite = req.url();
                void page.close().catch(() => undefined);
            }
        });
        // A window the page opens would be another tab in the signed-in window, on any site.
        page.on("popup", (p) => { void p.close().catch(() => undefined); });
    }
}
/** Signed in: why the page was closed, when it tried to leave the signed-in site. */
function leftSiteMessage(page, url) {
    const away = page?.__leftSite;
    const site = signedInScope()?.session.site;
    if (!away || !site)
        return null;
    let host = away;
    try {
        host = new URL(away).hostname;
    }
    catch { /* keep the address */ }
    return `${url} went to ${host}, which is not the signed-in site (${site}). Not audited: the page was closed before it loaded.`;
}
/**
 * Signed in: the page to audit, opened in the sign-in window's context, or why it can't be.
 * Called before navigation; afterSignedInLoad checks where the page landed.
 */
async function signedInPage(url) {
    const problem = signedInUrlProblem(url);
    if (problem)
        return { problem };
    try {
        return { page: await newSignedInPage() };
    }
    catch (e) {
        return { problem: e.message };
    }
}
/** Signed in: refuse a page that left the site or landed on a sign-in page; note its text for masking. */
async function afterSignedInLoad(page, url) {
    const left = leftSiteMessage(page, url);
    if (left)
        return left;
    const landed = page.url() || url;
    const sc = signedInScope();
    if (!sc)
        return null;
    if (!onSite(landed, sc.session.site))
        return `${url} went to ${new URL(landed).hostname}, which is not the signed-in site (${sc.session.site}): the sign-in may have ended. Sign in again with a11y_signin.`;
    const signInPath = /(^|[/_-])(log-?in|sign-?in|auth|sso)([/_.-]|$)/i;
    if (signInPath.test(new URL(landed).pathname) && !signInPath.test(new URL(url).pathname)) {
        return `${url} went to a sign-in page (${new URL(landed).pathname}): the sign-in has probably ended. Sign in again with a11y_signin, then audit again.`;
    }
    await collectPageTexts(page);
    return null;
}
let cachedBrowser = null;
// Concurrent tool calls must share ONE launch. Without this, N parallel audits
// each launched their own browser and only the last was cached, leaking the
// rest (and keeping the process alive after closeBrowser()).
let launching = null;
/** Why the last attempt to get a browser failed (not installed, blocked, crashed). */
let lastBrowserFailure;
const NO_BROWSER = "No headless browser available.";
/** The real reason no browser is available, for the audit's message. */
function browserUnavailableReason() {
    return nodeTooOldReason() ?? lastBrowserFailure ?? NO_BROWSER;
}
/** Try to obtain a Playwright browser via the layered fallback. Null when none. */
async function getBrowser() {
    if (cachedBrowser)
        return cachedBrowser;
    if (!launching) {
        launching = launchBrowser().finally(() => {
            launching = null;
        });
    }
    return launching;
}
async function launchBrowser() {
    if (nodeTooOldReason())
        return null;
    try {
        // Optional dependency — absent installs simply fall back to static mode.
        const pw = await import("playwright-core");
        // In-audit path degrades fast: resolve env → discovered → managed, but only
        // auto-install mid-audit when explicitly opted in (A11Y_AUTO_INSTALL=1), to
        // avoid a multi-minute install stalling a tool call. `malimbeba doctor --fix`
        // and a11y_browser_check{install:true} are the blessed provisioning surfaces.
        const res = await resolveBrowser({ autoInstall: process.env["A11Y_AUTO_INSTALL"] === "1" });
        if (!res.usable) {
            lastBrowserFailure = `${NO_BROWSER} ${res.detail}`;
            return null;
        }
        try {
            const browser = await pw.chromium.launch({ ...launchOptionsFrom(res), timeout: BROWSER_LAUNCH_TIMEOUT_MS });
            browser.on("disconnected", () => { cachedBrowser = null; });
            cachedBrowser = browser;
            lastBrowserFailure = undefined;
            return browser;
        }
        catch (e) {
            lastBrowserFailure = describeLaunchError(e);
            return null;
        }
    }
    catch (e) {
        // playwright-core itself is missing (an optional dependency) or failed to load.
        lastBrowserFailure = `${NO_BROWSER} playwright-core could not be loaded (${e?.message ?? "unknown error"}). Reinstall Malimbe, or set A11Y_BROWSER_PATH to an installed Chrome or Edge.`;
        return null;
    }
}
export async function closeBrowser() {
    const b = cachedBrowser;
    cachedBrowser = null;
    if (b && typeof b.close === "function") {
        try {
            await withTimeout(b.close(), CLOSE_TIMEOUT_MS, "browser close");
        }
        catch {
            // Close hung or failed; cachedBrowser is already null, so the next
            // getBrowser() launches fresh. A launched Playwright Browser exposes no
            // process handle, so there's nothing to force-kill here.
        }
    }
}
let fatalHandlersInstalled = false;
/**
 * Close the browser before the process dies of an uncaught exception or an
 * unhandled rejection, so no headless Chrome is left running. The error goes
 * to stderr (stdout is the MCP stream) and the process exits with code 1.
 * SIGINT, SIGTERM and stdin closing are handled where the server starts.
 */
export function installFatalHandlers() {
    if (fatalHandlersInstalled)
        return;
    fatalHandlersInstalled = true;
    const die = (kind) => (error) => {
        console.error(`Malimbe stopped after an ${kind}:`, error);
        Promise.allSettled([closeBrowser(), endSignIn()]).finally(() => process.exit(1));
    };
    process.on("uncaughtException", die("uncaught exception"));
    process.on("unhandledRejection", die("unhandled rejection"));
}
const OP_PDF_TIMEOUT_MS = 30_000;
/** The headless browser's version string, or undefined when no browser is available. */
export async function browserVersion() {
    const b = await getBrowser();
    return b && typeof b.version === "function" ? String(b.version()) : undefined;
}
/**
 * Print an HTML document (Malimbe's own, e.g. an ACR) to a tagged PDF. No network:
 * every request from the page is aborted. Returns false when no browser is available.
 * Chrome's tags alone fail PDF/UA-1, so finishTaggedPdf adds what they lack (XMP, a RoleMap, LBody,
 * link Contents, Artifact backgrounds); test/pdf-ua.test.js holds the result to veraPDF's PDF/UA-1 rules.
 */
export async function htmlToPdf(html, path) {
    const b = await getBrowser();
    if (!b)
        return false;
    const page = await b.newPage();
    try {
        await page.route("**/*", (route) => route.abort("blockedbyclient"));
        await withTimeout(page.setContent(html, { waitUntil: "load" }), OP_PDF_TIMEOUT_MS, "ACR page load");
        const shown = await page.evaluate(() => ({
            title: document.title,
            lang: document.documentElement.lang,
            links: Array.from(document.querySelectorAll("a[href]")).map((a) => {
                const raw = a.getAttribute("href") ?? "";
                const name = (a.getAttribute("aria-label") || a.innerText || a.getAttribute("title") || "").replace(/\s+/g, " ").trim();
                return { href: raw.startsWith("#") ? raw : a.href, name };
            }),
        }));
        const printed = await withTimeout(page.pdf({ format: "Letter", printBackground: true, tagged: true, outline: true, margin: { top: "0.6in", bottom: "0.6in", left: "0.6in", right: "0.6in" } }), OP_PDF_TIMEOUT_MS, "PDF print");
        writeFileSync(path, await finishTaggedPdf(printed, { links: shown.links, title: shown.title, lang: shown.lang }));
        return true;
    }
    finally {
        await page.close().catch(() => undefined);
    }
}
/**
 * Render a URL in a headless browser and return its flattened DOM.
 * Resolves with mode "static" and a reason when no browser is available —
 * the caller must report which mode produced the result.
 */
export async function renderPage(url, timeoutMs = 20000) {
    // Signed in, a page off the site is refused before anything is sent to it.
    const offSite = signedInScope() ? signedInUrlProblem(url) : null;
    if (offSite)
        return { mode: "static", html: "", runtimeFindings: [], degradedReason: offSite };
    try {
        await assertRedirectChainAllowed(url);
    }
    catch (e) {
        return { mode: "static", html: "", runtimeFindings: [], degradedReason: e.message };
    }
    const signed = signedInScope();
    const browser = signed ? null : await getBrowser();
    if (!signed && !browser) {
        return {
            mode: "static",
            html: "",
            runtimeFindings: [],
            degradedReason: browserUnavailableReason(),
        };
    }
    let page = null;
    try {
        if (signed) {
            const got = await signedInPage(url);
            if (!got.page)
                return { mode: "static", html: "", runtimeFindings: [], degradedReason: got.problem };
            page = got.page;
        }
        else {
            page = await openPage(browser);
        }
        await guardPage(page);
        await page.setViewportSize({ width: 1280, height: 900 });
        const response = await navigate(page, url, timeoutMs);
        if (signed) {
            const problem = await afterSignedInLoad(page, url);
            if (problem)
                return { mode: "static", html: "", runtimeFindings: [], degradedReason: problem };
        }
        // Stack evidence first: the rendered checks move focus around, which some widgets react to.
        const stackEvidence = await withTimeout(collectStackEvidence(page, url, response ? response.headers() : null), OP_TIMEOUT_MS, "stack evidence");
        // axe-core next, on the page as loaded: the rendered checks after it move
        // focus, and the reflow check resizes the viewport.
        const axe = await runAxeForRender(page);
        const out = await runRuntimeChecks(page);
        return {
            mode: "browser", html: out.html, runtimeFindings: out.findings, stackEvidence,
            review: axe.review ? [axe.review, ...out.reviews] : out.reviews, facts: out.facts,
            axeFindings: axe.findings, ...(axe.axe ? { axe: axe.axe } : {}),
            status: response ? response.status() : 200, finalUrl: page.url() || url,
            responseHeaders: response ? response.headers() : null,
        };
    }
    catch (e) {
        const left = leftSiteMessage(page, url);
        if (left)
            return { mode: "static", html: "", runtimeFindings: [], degradedReason: left };
        const msg = e?.message ?? "render failed";
        return { mode: "static", html: "", runtimeFindings: [], degradedReason: `Render failed: ${msg}` };
    }
    finally {
        if (page) {
            // Signed in: text the page added after it loaded (a feed, a toast) is masked too.
            if (signed && !page.isClosed())
                await collectPageTexts(page);
            try {
                await page.close();
            }
            catch {
                /* ignore */
            }
        }
    }
}
/**
 * Open a live Playwright page for callers that need to execute in-page code
 * (e.g. injecting axe-core). The caller MUST call close().
 */
export async function renderPageRaw(url, timeoutMs = 25000, opts = {}) {
    // Signed in, a page off the site is refused before anything is sent to it.
    const offSite = signedInScope() ? signedInUrlProblem(url) : null;
    if (offSite)
        return { ok: false, page: null, error: offSite, close: async () => { } };
    try {
        await assertRedirectChainAllowed(url);
    }
    catch (e) {
        return { ok: false, page: null, error: e.message, close: async () => { } };
    }
    const signed = signedInScope();
    const browser = signed ? null : await getBrowser();
    if (!signed && !browser) {
        return {
            ok: false,
            page: null,
            error: browserUnavailableReason(),
            close: async () => { },
        };
    }
    let page = null;
    try {
        if (signed) {
            const got = await signedInPage(url);
            if (!got.page)
                return { ok: false, page: null, error: got.problem, close: async () => { } };
            page = got.page;
        }
        else {
            page = await openPage(browser);
        }
        await guardPage(page);
        await page.setViewportSize({ width: 1280, height: 900 });
        const response = await navigate(page, url, timeoutMs, opts.settle ?? true);
        if (signed) {
            const problem = await afterSignedInLoad(page, url);
            if (problem) {
                await page.close().catch(() => undefined);
                return { ok: false, page: null, error: problem, close: async () => { } };
            }
        }
        const p = page;
        return {
            ok: true,
            page: p,
            responseHeaders: response ? response.headers() : null,
            status: response ? response.status() : 200,
            finalUrl: p.url() || url,
            close: async () => {
                // Signed in: text the page added while it was checked (a feed, a toast) is masked too.
                if (signed && !p.isClosed())
                    await collectPageTexts(p);
                try {
                    await p.close();
                }
                catch {
                    /* ignore */
                }
            },
        };
    }
    catch (e) {
        if (page) {
            try {
                await page.close();
            }
            catch {
                /* ignore */
            }
        }
        const left = leftSiteMessage(page, url);
        return { ok: false, page: null, error: left ?? `Could not load ${url}: ${plainMessage(e)}`, close: async () => { } };
    }
}
