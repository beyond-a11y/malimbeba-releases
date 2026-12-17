// Every request Malimbe makes itself goes through here, so a company proxy applies to all of them.
//
// HTTPS_PROXY, HTTP_PROXY and NO_PROXY (either case) are the standard variables. Node's own fetch
// ignores them. This computer's own addresses never go through the proxy: they are the demo server,
// the developer's local site and the UI.
import { EnvHttpProxyAgent, fetch as undiciFetch } from "undici";
const LOOPBACK = ["localhost", "127.0.0.1", "[::1]"];
function isLoopback(hostname) {
    const host = hostname.toLowerCase();
    return LOOPBACK.includes(host) || host.endsWith(".localhost") || /^127\.\d+\.\d+\.\d+$/.test(host);
}
function proxyAddress(env, name) {
    const value = (env[name.toLowerCase()] || env[name])?.trim();
    if (!value)
        return undefined;
    try {
        const url = new URL(value);
        if (!url.hostname || !/^https?:$/.test(url.protocol))
            throw new Error();
        return value;
    }
    catch {
        // Never repeat the value: proxy addresses often hold a password.
        throw new Error(`${name} is not a proxy address Malimbe can use. Expected the form http://proxy.example.com:8080.`);
    }
}
/** The proxy the environment asks for, or undefined. Throws when the address is unusable. */
export function proxyFromEnv(env = process.env) {
    const http = proxyAddress(env, "HTTP_PROXY");
    const https = proxyAddress(env, "HTTPS_PROXY");
    if (!http && !https)
        return undefined;
    const bypass = (env["no_proxy"] || env["NO_PROXY"] || "").split(/[\s,]+/).filter(Boolean);
    return { ...(http ? { http } : {}), ...(https ? { https } : {}), bypass };
}
/** The same proxy in the form Playwright takes. One address serves the browser: HTTPS_PROXY, else HTTP_PROXY. */
export function browserProxy(env = process.env) {
    const settings = proxyFromEnv(env);
    if (!settings)
        return undefined;
    // NO_PROXY=* means no proxy at all, as in curl and Node.
    if (settings.bypass.includes("*"))
        return undefined;
    const url = new URL((settings.https ?? settings.http));
    return {
        server: `${url.protocol}//${url.host}`,
        bypass: chromeBypass([...LOOPBACK, ...settings.bypass]).join(","),
        ...(url.username ? { username: decodeURIComponent(url.username), password: decodeURIComponent(url.password) } : {}),
    };
}
/**
 * NO_PROXY entries in the form Chrome's bypass list needs. Chrome reads "example.com" as that host
 * only, while NO_PROXY means the domain and its subdomains, so "*.example.com" is added beside it.
 */
export function chromeBypass(entries) {
    const out = [];
    for (const raw of entries) {
        const entry = raw.trim();
        if (!entry)
            continue;
        out.push(entry);
        const bare = entry.replace(/^\*?\./, "");
        if (entry === bare && /[a-z]/i.test(bare) && !bare.includes(":") && !bare.includes("/") && !bare.includes("*"))
            out.push(`*.${bare}`);
    }
    return [...new Set(out)];
}
/**
 * NO_PROXY in undici's form. undici reads "example.com" as that host only; NO_PROXY means the domain
 * and its subdomains (curl, the audit browser), so ".example.com" is added beside it.
 */
function withSubdomains(entries) {
    const out = [];
    for (const entry of entries) {
        out.push(entry);
        if (/^[a-z0-9-]+(\.[a-z0-9-]+)*$/i.test(entry) && /[a-z]/i.test(entry))
            out.push(`.${entry}`);
    }
    return [...new Set(out)];
}
const agents = new Map();
/** One agent per set of proxy settings, so connections are reused across a crawl. */
function agentFor(settings) {
    const key = JSON.stringify(settings);
    let agent = agents.get(key);
    if (!agent) {
        agent = new EnvHttpProxyAgent({
            httpProxy: settings.http ?? settings.https,
            httpsProxy: settings.https ?? settings.http,
            noProxy: withSubdomains(settings.bypass).join(","),
        });
        agents.set(key, agent);
    }
    return agent;
}
/** fetch() that honours the company proxy. */
export async function outboundFetch(url, init = {}, env = process.env) {
    const settings = proxyFromEnv(env);
    if (!settings || isLoopback(new URL(url).hostname))
        return fetch(url, init);
    // undici's own fetch, not the global one: an agent only works with the undici version it came from.
    const options = { ...init, dispatcher: agentFor(settings) };
    return (await undiciFetch(url, options));
}
