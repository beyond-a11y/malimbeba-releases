/**
 * Bot-protection challenge detection.
 *
 * A challenge or block page can arrive with HTTP 200. Auditing it as the site
 * produces a confident, wrong result (a crawl of ryan.com's Imperva challenge
 * reported PASS). Each signature here is chosen to match the challenge page
 * only: several vendors inject scripts on every normal page too (Cloudflare's
 * /cdn-cgi/challenge-platform/ JS detections, Imperva's /_Incapsula_Resource
 * script), so those markers alone are deliberately NOT signatures.
 */
import { signedInScope } from "./signin.js";
const SIGNATURES = [
    // Imperva: the challenge page is a full-height iframe onto _Incapsula_Resource.
    { vendor: "Imperva (Incapsula)", test: /<iframe[^>]+src=["']?\/_Incapsula_Resource|Incapsula incident ID/i },
    // Cloudflare: the challenge options object and title exist only on challenge pages.
    { vendor: "Cloudflare", test: /window\._cf_chl_opt|<title>\s*Just a moment\.\.\.\s*<\/title>|<title>\s*Attention Required! \| Cloudflare\s*<\/title>/i },
    // DataDome: block pages load the captcha from captcha-delivery.com.
    { vendor: "DataDome", test: /\bgeo\.captcha-delivery\.com|\bct\.captcha-delivery\.com/i },
    // HUMAN (PerimeterX): the block page renders a #px-captcha container.
    { vendor: "HUMAN (PerimeterX)", test: /id=["']px-captcha["']/i },
    // Akamai Bot Manager interstitial.
    { vendor: "Akamai", test: /id=["']sec-if-cpt-container["']|<title>\s*Access Denied\s*<\/title>[\s\S]*errors\.edgesuite\.net/i },
    // AWS WAF challenge / CAPTCHA action.
    { vendor: "AWS WAF", test: /window\.gokuProps\s*=/i },
    // Sucuri firewall block page.
    { vendor: "Sucuri", test: /<title>\s*Sucuri WebSite Firewall/i },
    // Shopify's edge challenge (seen 2026-11-18 after repeated requests).
    { vendor: "Shopify", test: /<title>[^<]*Verifying your connection/i },
];
/** Name of the bot-protection vendor whose challenge page this is, or null. */
export function detectChallenge(html) {
    if (!html)
        return null;
    for (const s of SIGNATURES)
        if (s.test.test(html))
            return s.vendor;
    return null;
}
/**
 * Cloudflare's block page ("Sorry, you have been blocked"): it shares the "Attention Required!"
 * title with Cloudflare's old check page, but nothing on it can be completed. Seen on upwork.com,
 * 2026-12-24: HTTP 403, no cf-mitigated header, heading data-translate="block_headline".
 */
export function isCloudflareBlock(html) {
    return /data-translate=["']block_headline["']|<h1[^>]*>\s*Sorry, you have been blocked\s*<\/h1>/i.test(html || "");
}
function header(headers, name) {
    if (!headers)
        return undefined;
    for (const [k, v] of Object.entries(headers))
        if (k.toLowerCase() === name)
            return v;
    return undefined;
}
/**
 * The vendor whose challenge this response is, from its markup or, for Cloudflare, from the
 * "cf-mitigated: challenge" header it sets on every challenge response, whatever the page says
 * (developers.cloudflare.com/cloudflare-challenges/challenge-types/challenge-pages/detect-response/).
 */
export function challengeVendor(html, headers) {
    const vendor = detectChallenge(html);
    if (vendor)
        return vendor;
    if (header(headers, "cf-mitigated")?.trim().toLowerCase() === "challenge")
        return "Cloudflare";
    return null;
}
/**
 * Why a loaded page must not be audited, or null when it can be. Checks the
 * challenge first so a 403 challenge names its vendor. Signed in, a refusal (401, 403) or a
 * challenge also says what may have caused it and how the person can tell: the response alone
 * often can't (Upwork's 403s, 2026-12-24, gave no reason).
 */
export function unauditableReason(status, html, ctx = {}) {
    const signedIn = ctx.signedIn ?? signedInScope() !== undefined;
    const vendor = challengeVendor(html, ctx.headers);
    if (vendor === "Cloudflare" && isCloudflareBlock(html)) {
        const base = `Bot protection (Cloudflare) blocked this page${status ? ` (HTTP ${status})` : ""} instead of showing the site, so it was not audited. It's a block, not a check: there is nothing to complete.`;
        if (!signedIn)
            return base;
        return `${base} The site's bot protection refuses Malimbe's window, so this page can't be audited signed in. Only the site's owner can let Malimbe through.`;
    }
    if (vendor) {
        const base = `Bot protection (${vendor}) served a challenge page${status ? ` (HTTP ${status})` : ""} instead of the site, so it was not audited.`;
        if (!signedIn)
            return base;
        return `${base} Open this page yourself in the sign-in window and complete the check if one shows, then audit again. If the check comes back every time, the site's bot protection won't let Malimbe's window through, and this page can't be audited signed in.`;
    }
    if ((status ?? 200) < 400)
        return null;
    if (signedIn && status === 401) {
        return "HTTP 401: the site asked for a sign-in for this page, so it was not audited. The sign-in may have ended, or this account may not reach this page. Open the page yourself in the sign-in window: if it asks you to sign in, sign in there (or start again with a11y_signin), then audit again.";
    }
    if (signedIn && status === 403) {
        const viaCloudflare = header(ctx.headers, "cf-ray") !== undefined;
        return "HTTP 403: the site refused this page, so it was not audited. " +
            (viaCloudflare ? "The response came through Cloudflare (cf-ray header) but isn't marked as a Cloudflare challenge, so Malimbe" : "Malimbe") +
            " can't tell from the response why it was refused: the site's bot protection may have refused Malimbe's window, the sign-in may have ended, or this account may not be allowed to open the page." +
            " To find out, open the page yourself in the sign-in window. If it shows a check, complete it; if it asks you to sign in, sign in; then audit again." +
            " If it opens normally there and the audit still gets HTTP 403, the site is refusing pages that Malimbe opens.";
    }
    return `HTTP ${status}: the page returned an error, so it was not audited.`;
}
