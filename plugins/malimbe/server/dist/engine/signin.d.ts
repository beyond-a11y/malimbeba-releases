export declare const SIGNIN_IDLE_MS: number;
/** Raised when a signed-in audit can't run; its message says what to do. */
export declare class SignInError extends Error {
}
interface Session {
    browser: any;
    context: any;
    site: string;
    startedAt: number;
    lastUsed: number;
    timer?: ReturnType<typeof setTimeout>;
    running: number;
}
export interface SignedScope {
    session: Session;
    keepPageText: boolean;
    pageTexts: Set<string>;
}
/** The signed-in scope of the running tool call, if it runs signed in. */
export declare function signedInScope(): SignedScope | undefined;
/** The site a host belongs to: its registrable domain, roughly (www.upwork.com → upwork.com). */
export declare function siteOf(hostname: string): string;
/** True when url is on site (the site itself or one of its subdomains). */
export declare function onSite(url: string, site: string): boolean;
export interface SignInStatus {
    active: boolean;
    site?: string;
    startedAt?: string;
    minutesUntilIdleEnd?: number;
}
export declare function signInStatus(): SignInStatus;
export interface StartedSignIn {
    site: string;
    url: string;
    replaced?: string;
    note?: string;
}
/** How many sign-in windows are open. */
export declare function openSignInWindows(): number;
export declare function startSignIn(url: string, opts?: {
    headless?: boolean;
}): Promise<StartedSignIn>;
/** Close the sign-in window; the sign-in goes with it. True when one was open. */
export declare function endSignIn(): Promise<boolean>;
/** Run fn signed in: its pages open in the sign-in window's context. */
export declare function runSignedIn<T>(opts: {
    keepPageText?: boolean;
}, fn: () => Promise<T>): Promise<T>;
/** Why url can't be audited signed in, or null when it can. */
export declare function signedInUrlProblem(url: string): string | null;
/** A page in the sign-in window's context, for render.ts. */
export declare function newSignedInPage(): Promise<any>;
/** Note the page's text, so the result can be masked. Signed-in pages only. */
export declare function collectPageTexts(page: any): Promise<void>;
export interface MaskContext {
    site: string;
    pageTexts: Iterable<string>;
    keepPageText?: boolean;
}
/** Mask a result (a string or a JSON value) as a signed-in tool returns it. */
export declare function maskSignedInValue<T>(value: T, ctx: MaskContext): T;
/** Mask value with the running signed-in scope; unchanged outside one. */
export declare function maskForSignedIn<T>(value: T): T;
/** An MCP tool result, masked: text content (JSON or Markdown) and structuredContent. */
export declare function maskToolResult<T extends {
    content?: Array<{
        type: string;
        text?: string;
    }>;
    structuredContent?: unknown;
}>(result: T): T;
export {};
