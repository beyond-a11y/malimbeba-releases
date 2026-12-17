type Env = Record<string, string | undefined>;
export interface ProxySettings {
    http?: string;
    https?: string;
    /** NO_PROXY entries, trimmed. */
    bypass: string[];
}
export interface BrowserProxy {
    server: string;
    bypass: string;
    username?: string;
    password?: string;
}
/** The proxy the environment asks for, or undefined. Throws when the address is unusable. */
export declare function proxyFromEnv(env?: Env): ProxySettings | undefined;
/** The same proxy in the form Playwright takes. One address serves the browser: HTTPS_PROXY, else HTTP_PROXY. */
export declare function browserProxy(env?: Env): BrowserProxy | undefined;
/**
 * NO_PROXY entries in the form Chrome's bypass list needs. Chrome reads "example.com" as that host
 * only, while NO_PROXY means the domain and its subdomains, so "*.example.com" is added beside it.
 */
export declare function chromeBypass(entries: readonly string[]): string[];
/** fetch() that honours the company proxy. */
export declare function outboundFetch(url: string, init?: RequestInit, env?: Env): Promise<Response>;
export {};
