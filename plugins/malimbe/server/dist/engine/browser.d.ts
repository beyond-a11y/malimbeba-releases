/**
 * Chromium provisioning for Malimbe, resolved as a LAYERED FALLBACK so the
 * tool works out of the box for both individual devs and CI/locked-down setups:
 *
 *   1. A11Y_BROWSER_PATH   — explicit binary the user pointed at.
 *   2. A11Y_BROWSER_CHANNEL — reuse an installed Chrome/Edge by channel.
 *   3. Discovered           — probe the OS's usual Chrome/Edge locations (zero install).
 *   4. Playwright-managed    — a Chromium already installed via `playwright install`.
 *   5. Installed-now         — auto-run `playwright install chromium` (default; opt out with A11Y_AUTO_INSTALL=0).
 *   6. None                  — no browser; caller degrades to static and says so.
 *
 * Provisioning is LAZY (on first browser need), never at npm-install time — so
 * `npm i` stays fast and offline-safe, and the ~150MB download only happens for
 * users who actually run a browser-dependent audit.
 */
export type ResolveMethod = "path-env" | "channel-env" | "discovered" | "playwright-managed" | "installed-now" | "none";
export interface BrowserResolution {
    usable: boolean;
    method: ResolveMethod;
    executablePath?: string;
    channel?: string;
    detail: string;
    candidatesTried?: string[];
}
/** The bundled playwright-core's own CLI (cli.js), or undefined when playwright-core is absent. */
export declare function playwrightCliPath(): string | undefined;
/** Why this Node version cannot run browser audits, or undefined when it can. */
export declare function nodeTooOldReason(version?: string): string | undefined;
/**
 * Resolve a usable browser via the layered fallback.
 * @param opts.autoInstall default true unless A11Y_AUTO_INSTALL=0. Set false to
 *   report readiness WITHOUT triggering a download (used by the check tool).
 */
export declare function resolveBrowser(opts?: {
    autoInstall?: boolean;
}): Promise<BrowserResolution>;
/**
 * Launch options for Playwright derived from a resolution.
 *
 * Chrome's sandbox is on: audited pages are untrusted. Containers and root accounts often cannot
 * run it; A11Y_BROWSER_NO_SANDBOX=1 is the administrator's decision to go without.
 */
export declare function launchOptionsFrom(res: BrowserResolution, env?: Record<string, string | undefined>): Record<string, unknown>;
/**
 * How long any browser launch may take. Chrome can need more than 15 s on a busy or slow machine (release
 * run 51510682944, 2026-12-24), and a launch that is merely slow should not fail the audit.
 */
export declare const BROWSER_LAUNCH_TIMEOUT_MS = 60000;
/** A browser launch failure in plain words: Playwright's own first lines, without its banner. */
export declare function describeLaunchError(error: unknown): string;
/**
 * Really start and close the resolved browser, so "Ready" means it can run
 * (a channel that is not installed, or a policy block, shows up here).
 */
export declare function probeLaunch(res: BrowserResolution, timeoutMs?: number): Promise<{
    ok: boolean;
    version?: string;
    error?: string;
}>;
/** resolveBrowser, then a real launch: unusable when the browser cannot start. */
export declare function resolveAndProbe(opts?: {
    autoInstall?: boolean;
}): Promise<BrowserResolution>;
