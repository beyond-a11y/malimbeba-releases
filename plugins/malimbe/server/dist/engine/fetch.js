import { parse } from "node-html-parser";
import he from "he"; // CommonJS: default import only
import { humanChecksFor } from "../rules/wcagCoverage.js";
import { auditHtml } from "./audit.js";
import { offSiteHost, renderPage } from "./render.js";
import { assertUrlAllowed } from "./ssrfGuard.js";
import { outboundFetch } from "./outbound.js";
import { explainNetworkError } from "./net.js";
import { challengeVendor, unauditableReason } from "./challenge.js";
import { detectStack, pickHeaders, staticStackEvidence } from "./stack.js";
import { signedInScope } from "./signin.js";
const HARD_PAGE_CAP = 20;
const MAX_REDIRECTS = 10;
/** The static fetch reads at most this much of a page; real pages are far smaller. */
export const MAX_PAGE_BYTES = 10 * 1024 * 1024;
class PageTooLargeError extends Error {
}
/** The response body as text, refusing past MAX_PAGE_BYTES instead of holding it all in memory. */
async function readCapped(res) {
    const declared = Number(res.headers.get("content-length"));
    if (declared > MAX_PAGE_BYTES) {
        await res.body?.cancel().catch(() => undefined);
        throw new PageTooLargeError();
    }
    if (!res.body)
        return "";
    const chunks = [];
    let total = 0;
    const reader = res.body.getReader();
    for (;;) {
        const { done, value } = await reader.read();
        if (done)
            break;
        total += value.byteLength;
        if (total > MAX_PAGE_BYTES) {
            await reader.cancel().catch(() => undefined);
            throw new PageTooLargeError();
        }
        chunks.push(value);
    }
    return Buffer.concat(chunks).toString("utf8");
}
/**
 * fetch() with `redirect: "follow"` never lets the caller see intermediate
 * hops, so a public URL that redirects to a blocked host would sail
 * straight through a single pre-fetch check. This follows redirects
 * manually, validating EVERY hop before it's requested.
 */
async function fetchFollowingRedirects(start, init) {
    let current = start;
    for (let i = 0; i <= MAX_REDIRECTS; i++) {
        assertUrlAllowed(current.href);
        const res = await outboundFetch(current.href, { ...init, redirect: "manual" });
        const isRedirect = res.status >= 300 && res.status < 400 && res.headers.has("location");
        if (!isRedirect)
            return { res, finalUrl: current.href };
        const next = new URL(res.headers.get("location"), current);
        if (next.protocol !== "http:" && next.protocol !== "https:") {
            throw new Error(`Redirected to unsupported protocol: ${next.protocol}`);
        }
        current = next;
    }
    throw new Error("Too many redirects");
}
/** Why the static fetch failed, in words that name the fix. */
function fetchErrorMessage(e, url) {
    if (e instanceof PageTooLargeError) {
        return `The page is larger than ${MAX_PAGE_BYTES / 1024 / 1024} MB, so the static fetch stopped reading it. Audit it with a browser (render "browser") instead.`;
    }
    const message = e?.message ?? "";
    // Malimbe's own refusals (blocked host, redirect protocol, too many redirects) are already plain.
    if (/^(Refused:|Redirected to unsupported protocol|Too many redirects)/.test(message))
        return message;
    return explainNetworkError(e, url);
}
function stripHash(u) {
    try {
        const x = new URL(u);
        x.hash = "";
        return x.href;
    }
    catch {
        return u;
    }
}
/** Fetch a URL and return its HTML (only for http/https, HTML content types). */
export async function fetchHtml(url, timeoutMs = 10000) {
    let parsed;
    try {
        parsed = new URL(url);
    }
    catch {
        return { url, finalUrl: url, status: 0, ok: false, html: "", error: "Invalid URL" };
    }
    if (parsed.protocol !== "http:" && parsed.protocol !== "https:") {
        return { url, finalUrl: url, status: 0, ok: false, html: "", error: "Only http/https URLs are supported" };
    }
    const ctrl = new AbortController();
    const timer = setTimeout(() => ctrl.abort(), timeoutMs);
    try {
        const { res, finalUrl } = await fetchFollowingRedirects(parsed, {
            signal: ctrl.signal,
            headers: { "user-agent": "accessibility-mcp-server/0.2 (+a11y-audit)" },
        });
        if (res.status === 407) {
            await res.body?.cancel().catch(() => undefined);
            return { url, finalUrl, status: 407, ok: false, html: "", error: explainNetworkError(new Error("Proxy response (407)"), url) };
        }
        const ct = res.headers.get("content-type") || "";
        if (!/html/i.test(ct)) {
            return { url, finalUrl, status: res.status, ok: false, html: "", error: `Non-HTML content-type: ${ct || "unknown"}` };
        }
        const html = await readCapped(res);
        // A bot-protection challenge is not the site, even with HTTP 200.
        const resHeaders = Object.fromEntries(res.headers);
        if (challengeVendor(html, resHeaders)) {
            return { url, finalUrl, status: res.status, ok: false, html: "", error: unauditableReason(res.status, html, { headers: resHeaders }) };
        }
        const h = res.headers;
        const setCookies = typeof h.getSetCookie === "function" ? h.getSetCookie() : (h.get("set-cookie") ? [h.get("set-cookie")] : []);
        return { url, finalUrl, status: res.status, ok: res.ok, html, headers: pickHeaders(res.headers), setCookies };
    }
    catch (e) {
        return { url, finalUrl: url, status: 0, ok: false, html: "", error: fetchErrorMessage(e, url) };
    }
    finally {
        clearTimeout(timer);
    }
}
/** Extract same-origin, http(s), de-duplicated page links from a document. */
export function sameOriginLinks(html, baseUrl) {
    let base;
    try {
        base = new URL(baseUrl);
    }
    catch {
        return [];
    }
    const root = parse(html);
    const out = new Set();
    for (const a of root.querySelectorAll("a[href]")) {
        // getAttribute() decodes legacy entities without a semicolon even inside
        // attributes, so "?locale=en&region=US" became "?locale=en®ion=US". HTML
        // leaves "&reg" undecoded in an attribute when a letter, digit or "=" follows;
        // he's isAttributeValue mode applies exactly that rule to the raw value.
        const raw = a.rawAttributes["href"];
        if (!raw)
            continue;
        const href = he.decode(raw, { isAttributeValue: true });
        let u;
        try {
            u = new URL(href, base);
        }
        catch {
            continue;
        }
        if (u.protocol !== "http:" && u.protocol !== "https:")
            continue;
        if (u.host !== base.host)
            continue;
        u.hash = "";
        out.add(u.href);
    }
    return [...out];
}
/**
 * Malimbe static rules that an axe-core rule checks on the live page:
 * img-alt (image-alt), control-label (label, select-name,
 * aria-input-field-name), button-name, link-name, html-lang (html-has-lang),
 * heading-order, empty-heading, valid-role (aria-roles), viewport-zoom
 * (meta-viewport), aria-hidden-focusable (aria-hidden-focus), contrast-inline
 * (color-contrast). focus-outline-none is covered by the rendered focus check.
 */
const STATIC_COVERED_BY_AXE = new Set([
    "img-alt", "control-label", "button-name", "link-name", "html-lang", "heading-order", "empty-heading",
    "valid-role", "viewport-zoom", "aria-hidden-focusable", "contrast-inline", "focus-outline-none",
]);
/** Rendered checks that axe-core also makes (color-contrast, target-size). */
const RENDERED_COVERED_BY_AXE = new Set(["contrast-computed", "target-size"]);
/** Said in every static-mode report: which checks need a rendered page and did not run. */
export const RENDERED_CHECKS_NOT_RUN = {
    ruleId: "rendered-checks-not-run", criterion: "WCAG 2.2 A and AA", title: "axe-core and the rendered checks did not run",
    selector: "document", snippet: "",
    detail: "The markup was read without a browser, so axe-core (the WCAG 2.2 A/AA audit of record) did not run, and neither did computed text contrast, reflow, non-text contrast, focus indicators and target size. Only Malimbe's static rules ran.",
    check: "Audit it with a browser (a11y_audit_url with render 'browser', or a11y_audit_demo for unhosted code; a11y_browser_check says what is missing), or check these criteria by hand.",
};
/**
 * Add the rendered checks' results to a static-rules audit of the same page:
 * findings (with the summary recounted), review items, and the page facts.
 * In static mode a review item says the rendered checks did not run.
 * withHumanChecks: also attach the per-criterion human-check list (single
 * page reports; a crawl lists it once for the whole crawl).
 */
export function addRenderedResults(result, page, withHumanChecks, ruleIds) {
    const axeRan = page.mode === "browser" && !!page.axe;
    // When axe ran, it is the audit of record for what both check: Malimbe's
    // static rule and its rendered text-contrast and target-size checks are
    // dropped there, so one defect is never reported twice.
    const own = axeRan ? result.findings.filter((f) => !STATIC_COVERED_BY_AXE.has(f.ruleId)) : result.findings;
    const rendered = axeRan ? page.runtime.filter((f) => !RENDERED_COVERED_BY_AXE.has(f.ruleId)) : page.runtime;
    const wanted = (f) => !ruleIds?.length || ruleIds.includes(f.ruleId);
    const findings = [...(page.axeFindings ?? []), ...rendered, ...own].filter(wanted);
    const byImpact = { critical: 0, serious: 0, moderate: 0, minor: 0 };
    for (const f of findings)
        byImpact[f.impact]++;
    const review = page.mode === "browser" ? (page.review ?? []) : [RENDERED_CHECKS_NOT_RUN];
    const order = { critical: 0, serious: 1, moderate: 2, minor: 3 };
    findings.sort((a, b) => order[a.impact] - order[b.impact]);
    return {
        ...result,
        findings,
        summary: {
            ...result.summary, total: findings.length, byImpact, passed: findings.length === 0,
            rulesChecked: result.summary.rulesChecked + (axeRan ? page.axe.rulesRun : 0),
        },
        ...(axeRan ? { axe: page.axe } : {}),
        review,
        ...(page.facts ? { facts: page.facts } : {}),
        ...(withHumanChecks ? { humanChecks: humanChecksFor(page.facts) } : {}),
    };
}
/**
 * Obtain a page's markup, optionally via a headless browser so that
 * JS-rendered content and shadow DOM are visible.
 * Always reports which mode actually produced the markup.
 */
export async function obtainHtml(url, render) {
    // Signed in, only the sign-in window will do: a fetch would audit the signed-out page.
    if (signedInScope()) {
        if (render === "static") {
            return { html: "", mode: "static", status: 0, ok: false, finalUrl: url, runtime: [], error: "Signed-in audits run in the sign-in window; render 'static' would audit the signed-out page. Use render 'browser' or 'auto'." };
        }
        render = "browser";
    }
    if (render === "browser" || render === "auto") {
        const r = await renderPage(url);
        if (r && r.mode === "browser") {
            // Report the real status and landing URL. Hard-coding 200 and the
            // requested URL meant an error page, or a redirect to a different site,
            // was audited as if it were the page asked for.
            const status = r.status ?? 200;
            const finalUrl = r.finalUrl ?? url;
            // Error pages and bot-protection challenges (which can be HTTP 200)
            // are not the page asked for.
            const blocked = unauditableReason(status, r.html, { headers: r.responseHeaders ?? null });
            if (blocked) {
                return { html: "", mode: "browser", status, ok: false, finalUrl, runtime: [], error: blocked };
            }
            return {
                html: r.html, mode: "browser", status, ok: true, finalUrl, runtime: r.runtimeFindings,
                ...(r.review ? { review: r.review } : {}), ...(r.facts ? { facts: r.facts } : {}),
                ...(r.axeFindings ? { axeFindings: r.axeFindings } : {}), ...(r.axe ? { axe: r.axe } : {}),
                ...(r.stackEvidence ? { stackEvidence: r.stackEvidence } : {}),
            };
        }
        if (render === "browser") {
            return {
                html: "", mode: "static", status: 0, ok: false, finalUrl: url, runtime: [],
                error: r?.degradedReason ?? "Headless render unavailable",
                degradedReason: r?.degradedReason,
            };
        }
        // auto: fall through to static, carrying the reason.
        const f = await fetchHtml(url);
        return { html: f.html, mode: "static", status: f.status, ok: f.ok, finalUrl: f.finalUrl, runtime: [], ...(f.error ? { error: f.error } : {}), degradedReason: r?.degradedReason, ...(f.ok ? { stackEvidence: staticStackEvidence(f.html, f.finalUrl, f.headers ?? null, f.setCookies) } : {}) };
    }
    const f = await fetchHtml(url);
    return { html: f.html, mode: "static", status: f.status, ok: f.ok, finalUrl: f.finalUrl, runtime: [], ...(f.error ? { error: f.error } : {}), ...(f.ok ? { stackEvidence: staticStackEvidence(f.html, f.finalUrl, f.headers ?? null, f.setCookies) } : {}) };
}
/**
 * Breadth-first crawl of same-origin pages starting at startUrl, auditing each.
 * @param maxPages Requested page cap (clamped to 1..20).
 * @param listed Pages to audit after startUrl instead of following links. Signed in, links are
 *   never followed (they could be "Log out" or "Delete account"): only startUrl and these.
 */
export async function crawlAudit(startUrl, maxPages, ruleIds, render = "auto", listed) {
    const cap = Math.max(1, Math.min(HARD_PAGE_CAP, Math.floor(maxPages) || 1));
    const start = stripHash(startUrl);
    const seen = new Set([start]);
    const queue = [start];
    const followLinks = !listed?.length && !signedInScope();
    for (const u of listed ?? []) {
        const s = stripHash(u);
        if (!seen.has(s)) {
            seen.add(s);
            queue.push(s);
        }
    }
    const pages = [];
    // Landing URLs already audited. Keyed on where a request ended up, not what
    // was asked for: www.ryan.com redirects to ryan.com, and the crawl then
    // audited ryan.com/ again as a "second" page, counting the homepage twice.
    const auditedAt = new Set();
    while (queue.length > 0 && pages.length < cap) {
        const url = queue.shift();
        const f = await obtainHtml(url, render);
        if (!f.ok || !f.html) {
            pages.push({ url, status: f.status, ok: false, error: f.error || "Fetch failed" });
            continue;
        }
        // A page that lands on another site is not the site being crawled (a
        // lapsed domain now serving someone else, a brand move). Don't audit it
        // or follow its links; say where it went.
        const away = offSiteHost(start, f.finalUrl);
        if (away) {
            pages.push({ url, status: f.status, ok: false, error: `Redirected off-site to ${away}; not audited. Re-run on that domain if it is the same organization.` });
            continue;
        }
        const landed = stripHash(f.finalUrl || url);
        if (auditedAt.has(landed))
            continue; // the same page, reached again by a redirect
        auditedAt.add(landed);
        seen.add(landed);
        const audited = addRenderedResults(auditHtml(f.html, ruleIds), f, false, ruleIds);
        const stack = f.stackEvidence ? detectStack(f.stackEvidence) : undefined;
        pages.push({ url, status: f.status, ok: true, renderMode: f.mode, result: audited, ...(stack ? { stack } : {}), ...(landed !== url ? { finalUrl: landed } : {}) });
        if (followLinks && pages.length < cap) {
            for (const link of sameOriginLinks(f.html, f.finalUrl)) {
                if (!seen.has(link) && seen.size < cap * 10) {
                    seen.add(link);
                    queue.push(link);
                }
            }
        }
    }
    return pages;
}
