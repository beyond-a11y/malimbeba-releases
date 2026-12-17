// Plain-words explanations for failed outbound requests (the static page fetch, the redirect
// safety pre-check), and Chrome's form of the NO_PROXY list. The requests themselves and the proxy
// settings live in outbound.ts.
//
// Certificates: Node trusts NODE_EXTRA_CA_CERTS (read when the process starts), which is how a
// TLS-inspecting proxy's company root certificate is added.
import { proxyFromEnv } from "./outbound.js";
/** The proxy address in use, or undefined (an unreadable address counts as none here). */
function proxyAddressFromEnv(env) {
    try {
        const settings = proxyFromEnv(env);
        return settings?.https ?? settings?.http;
    }
    catch {
        return undefined;
    }
}
const UNTRUSTED_CERT_CODES = new Set([
    "SELF_SIGNED_CERT_IN_CHAIN",
    "UNABLE_TO_GET_ISSUER_CERT_LOCALLY",
    "UNABLE_TO_GET_ISSUER_CERT",
    "UNABLE_TO_VERIFY_LEAF_SIGNATURE",
    "DEPTH_ZERO_SELF_SIGNED_CERT",
    "CERT_UNTRUSTED",
]);
/** Every code and message in an error's cause chain. */
function causeChain(error) {
    const out = [];
    let e = error;
    for (let depth = 0; e && depth < 6; depth++) {
        const err = e;
        out.push({
            ...(typeof err.code === "string" ? { code: err.code } : {}),
            message: typeof err.message === "string" ? err.message : String(e),
            ...(typeof err.name === "string" ? { name: err.name } : {}),
        });
        e = err.cause;
    }
    return out;
}
function hostOf(url) {
    try {
        return new URL(url).host;
    }
    catch {
        return url;
    }
}
/** A proxy address safe to show: any user name and password removed. */
export function withoutCredentials(address) {
    try {
        const u = new URL(address.includes("://") ? address : `http://${address}`);
        return `${u.protocol}//${u.host}`;
    }
    catch {
        return "(unreadable proxy address)";
    }
}
const PROXY_HINT = "If this computer reaches the web through a company proxy, set HTTPS_PROXY and HTTP_PROXY to its address (http://proxy.example.com:8080) and restart the MCP client.";
/**
 * A plain message for a failed request: what failed and which setting fixes it.
 * Never just "fetch failed".
 */
export function explainNetworkError(error, url, env = process.env) {
    const chain = causeChain(error);
    const host = hostOf(url);
    const codes = chain.map((c) => c.code).filter((c) => !!c);
    const code = (wanted) => codes.find(wanted);
    const proxyAddress = proxyAddressFromEnv(env);
    const proxyNamed = proxyAddress ? withoutCredentials(proxyAddress) : undefined;
    const theProxy = proxyNamed ? `The proxy (${proxyNamed})` : "The proxy";
    const untrusted = code((c) => UNTRUSTED_CERT_CODES.has(c));
    if (untrusted) {
        return `Could not reach ${host}: its certificate is not trusted by Node.js (${untrusted}). ` +
            "If your company inspects HTTPS traffic, set NODE_EXTRA_CA_CERTS to the path of the company's root certificate (a .pem file) and restart the MCP client. " +
            "If the site itself uses a self-signed certificate, add that certificate the same way.";
    }
    const expired = code((c) => c === "CERT_HAS_EXPIRED");
    if (expired)
        return `Could not reach ${host}: its certificate has expired (CERT_HAS_EXPIRED). The site has to renew it.`;
    if (code((c) => c === "ERR_TLS_CERT_ALTNAME_INVALID")) {
        return `Could not reach ${host}: its certificate is for a different name (ERR_TLS_CERT_ALTNAME_INVALID). Check the address.`;
    }
    const proxyStatus = chain.map((c) => /Proxy response \((\d+)\)/.exec(c.message)?.[1]).find(Boolean);
    if (proxyStatus === "407") {
        return `${theProxy} asked for a sign-in (HTTP 407). Put the user name and password in the proxy address (http://user:password@proxy.example.com:8080) in HTTPS_PROXY and HTTP_PROXY, or ask IT for a proxy that does not need one.`;
    }
    if (proxyStatus) {
        return `${theProxy} refused the connection to ${host} (HTTP ${proxyStatus}). Ask IT to allow ${host}, or add it to NO_PROXY if it is reachable without the proxy.`;
    }
    if (code((c) => c === "ENOTFOUND" || c === "EAI_AGAIN")) {
        return proxyNamed
            ? `Could not find ${host} (DNS lookup failed). Check the address, and that the proxy in HTTPS_PROXY (${proxyNamed}) is right.`
            : `Could not find ${host} (DNS lookup failed). Check the address. ${PROXY_HINT}`;
    }
    if (code((c) => c === "ECONNREFUSED")) {
        return proxyNamed
            ? `The connection was refused (ECONNREFUSED) by ${host} or by the proxy ${proxyNamed}. Check that the proxy address is right, and add hosts reachable without the proxy to NO_PROXY.`
            : `${host} refused the connection (ECONNREFUSED). Check the address and port, and that the site is running. ${PROXY_HINT}`;
    }
    const timedOut = chain.some((c) => c.name === "AbortError" || c.name === "TimeoutError") ||
        code((c) => c === "ETIMEDOUT" || c === "UND_ERR_CONNECT_TIMEOUT" || c === "UND_ERR_HEADERS_TIMEOUT");
    if (timedOut) {
        return proxyNamed
            ? `${host} did not answer in time. If it is an internal address that the proxy cannot reach, add it to NO_PROXY.`
            : `${host} did not answer in time. ${PROXY_HINT}`;
    }
    if (code((c) => c === "ECONNRESET" || c === "UND_ERR_SOCKET")) {
        return `The connection to ${host} was closed before an answer came (often a firewall or proxy). ${proxyNamed ? "Check the proxy settings (HTTPS_PROXY, NO_PROXY)." : PROXY_HINT}`;
    }
    const deepest = [...chain].reverse().find((c) => c.message && c.message !== "fetch failed");
    const detail = deepest ? `${deepest.message}${deepest.code ? ` (${deepest.code})` : ""}` : "the request failed";
    return `Could not reach ${host}: ${detail}. ${proxyNamed ? "Check the proxy settings (HTTPS_PROXY, NO_PROXY)." : PROXY_HINT}`;
}
