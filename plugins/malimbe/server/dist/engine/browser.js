import { existsSync } from "node:fs";
import { spawnSync } from "node:child_process";
import { createRequire } from "node:module";
import { dirname, join } from "node:path";
import { platform } from "node:os";
import { browserProxy } from "./outbound.js";
function envList(name) {
    const v = process.env[name];
    return v ? [v] : [];
}
/** Common Chrome / Edge / Chromium install locations by OS. */
function probePaths() {
    const p = platform();
    if (p === "win32") {
        const pf = process.env["ProgramFiles"] ?? "C:\\Program Files";
        const pf86 = process.env["ProgramFiles(x86)"] ?? "C:\\Program Files (x86)";
        const local = process.env["LOCALAPPDATA"] ?? "";
        return [
            `${pf}\\Google\\Chrome\\Application\\chrome.exe`,
            `${pf86}\\Google\\Chrome\\Application\\chrome.exe`,
            ...(local ? [`${local}\\Google\\Chrome\\Application\\chrome.exe`] : []),
            `${pf86}\\Microsoft\\Edge\\Application\\msedge.exe`,
            `${pf}\\Microsoft\\Edge\\Application\\msedge.exe`,
        ];
    }
    if (p === "darwin") {
        return [
            "/Applications/Google Chrome.app/Contents/MacOS/Google Chrome",
            "/Applications/Microsoft Edge.app/Contents/MacOS/Microsoft Edge",
            "/Applications/Chromium.app/Contents/MacOS/Chromium",
        ];
    }
    return [
        "/usr/bin/google-chrome",
        "/usr/bin/google-chrome-stable",
        "/usr/bin/chromium",
        "/usr/bin/chromium-browser",
        "/usr/bin/microsoft-edge",
        "/snap/bin/chromium",
    ];
}
function firstExisting(paths) {
    for (const p of paths) {
        try {
            if (p && existsSync(p))
                return p;
        }
        catch {
            /* ignore */
        }
    }
    return undefined;
}
/** Path to a Chromium already managed by Playwright, if installed. */
async function playwrightManaged() {
    try {
        const pw = await import("playwright-core");
        const p = pw.chromium.executablePath();
        return p && existsSync(p) ? p : undefined;
    }
    catch {
        return undefined;
    }
}
/** The bundled playwright-core's own CLI (cli.js), or undefined when playwright-core is absent. */
export function playwrightCliPath() {
    try {
        const pkg = createRequire(import.meta.url).resolve("playwright-core/package.json");
        const cli = join(dirname(pkg), "cli.js");
        return existsSync(cli) ? cli : undefined;
    }
    catch {
        return undefined;
    }
}
const INSTALL_TIMEOUT_MS = 300_000;
const INSTALL_ERROR_CHARS = 600;
/**
 * Install Chromium with the bundled playwright-core (the same version that will drive it),
 * never with whatever `npx` would download. It honours HTTPS_PROXY / NO_PROXY itself.
 */
async function autoInstall() {
    const cli = playwrightCliPath();
    if (!cli)
        return { error: "playwright-core is not installed with Malimbe, so Chromium cannot be installed automatically." };
    const run = spawnSync(process.execPath, [cli, "install", "chromium"], {
        encoding: "utf8",
        timeout: INSTALL_TIMEOUT_MS,
        windowsHide: true,
        stdio: ["ignore", "pipe", "pipe"],
    });
    if (run.error || run.status !== 0) {
        const why = (run.stderr || run.stdout || run.error?.message || `exit code ${run.status}`).trim().slice(-INSTALL_ERROR_CHARS);
        return { error: `Installing Chromium failed: ${why}` };
    }
    const path = await playwrightManaged();
    return path ? { path } : { error: "The Chromium install finished, but no browser was found where Playwright put it." };
}
/** Playwright exits the whole process on an older Node, so never import it there. */
const MIN_BROWSER_NODE_MAJOR = 20;
/** Why this Node version cannot run browser audits, or undefined when it can. */
export function nodeTooOldReason(version = process.versions.node) {
    if (Number(version.split(".")[0]) >= MIN_BROWSER_NODE_MAJOR)
        return undefined;
    return `Browser audits need Node.js ${MIN_BROWSER_NODE_MAJOR} or later; this is ${version}. Static (non-browser) audits still work.`;
}
const SETUP_HELP = "No usable browser found. Options: (a) install Chrome or Edge; " +
    "(b) run `malimbeba-doctor --fix` to install Chromium with the bundled Playwright; " +
    "(c) set A11Y_BROWSER_CHANNEL=chrome (or msedge) to reuse an installed browser; " +
    "(d) set A11Y_BROWSER_PATH to a browser binary. Static (non-browser) audits still work.";
/**
 * Resolve a usable browser via the layered fallback.
 * @param opts.autoInstall default true unless A11Y_AUTO_INSTALL=0. Set false to
 *   report readiness WITHOUT triggering a download (used by the check tool).
 */
export async function resolveBrowser(opts = {}) {
    // 0. Playwright itself needs a newer Node than this one.
    const tooOld = nodeTooOldReason();
    if (tooOld)
        return { usable: false, method: "none", detail: tooOld };
    // 1. Explicit binary.
    for (const p of envList("A11Y_BROWSER_PATH")) {
        if (existsSync(p))
            return { usable: true, method: "path-env", executablePath: p, detail: `Using A11Y_BROWSER_PATH: ${p}` };
        return { usable: false, method: "none", detail: `A11Y_BROWSER_PATH is set but does not exist: ${p}` };
    }
    // 2. Channel.
    for (const ch of envList("A11Y_BROWSER_CHANNEL")) {
        return { usable: true, method: "channel-env", channel: ch, detail: `Using A11Y_BROWSER_CHANNEL: ${ch}` };
    }
    // 3. Discover an installed Chrome/Edge (zero install).
    const candidates = probePaths();
    const found = firstExisting(candidates);
    if (found)
        return { usable: true, method: "discovered", executablePath: found, detail: `Discovered a browser at ${found}` };
    // 4. Playwright-managed Chromium.
    const managed = await playwrightManaged();
    if (managed)
        return { usable: true, method: "playwright-managed", executablePath: managed, detail: `Using Playwright-managed Chromium at ${managed}` };
    // 5. Auto-install (default on).
    const doInstall = opts.autoInstall ?? process.env["A11Y_AUTO_INSTALL"] !== "0";
    let installError;
    if (doInstall) {
        const installed = await autoInstall();
        if (installed.path)
            return { usable: true, method: "installed-now", executablePath: installed.path, detail: `Installed Chromium via Playwright at ${installed.path}` };
        installError = installed.error;
    }
    // 6. Nothing.
    return { usable: false, method: "none", detail: installError ? `${installError}\n${SETUP_HELP}` : SETUP_HELP, candidatesTried: candidates };
}
/**
 * Launch options for Playwright derived from a resolution.
 *
 * Chrome's sandbox is on: audited pages are untrusted. Containers and root accounts often cannot
 * run it; A11Y_BROWSER_NO_SANDBOX=1 is the administrator's decision to go without.
 */
export function launchOptionsFrom(res, env = process.env) {
    // Chrome asks accounts.google.com for sign-in state at launch; point that at a closed local port.
    // An installed Chrome still makes other background requests (clock, updates). They are not blocked
    // here: the same Google hosts serve fonts and scripts to the pages being audited.
    const opts = {
        args: ["--disable-dev-shm-usage", "--gaia-url=http://127.0.0.1:9/"],
        chromiumSandbox: env["A11Y_BROWSER_NO_SANDBOX"] !== "1",
    };
    const proxy = browserProxy(env);
    if (proxy)
        opts["proxy"] = proxy;
    if (res.executablePath)
        opts["executablePath"] = res.executablePath;
    else if (res.channel)
        opts["channel"] = res.channel;
    return opts;
}
/**
 * How long any browser launch may take. Chrome can need more than 15 s on a busy or slow machine (release
 * run 51510682944, 2026-12-24), and a launch that is merely slow should not fail the audit.
 */
export const BROWSER_LAUNCH_TIMEOUT_MS = 60_000;
const LAUNCH_ERROR_LINES = 6;
const LAUNCH_ERROR_CHARS = 800;
/** A browser launch failure in plain words: Playwright's own first lines, without its banner. */
export function describeLaunchError(error) {
    const raw = error instanceof Error ? error.message : String(error);
    const lines = raw
        .replace(/^browserType\.launch(?:PersistentContext)?: /, "")
        .split(/\r?\n/)
        .map((l) => l.trim())
        .filter((l) => l && !/[╔╗╚╝║═]/.test(l) && !/^=+/.test(l) && !/^Call log:?$/i.test(l))
        // Playwright's call log ("- <launching> /path/chrome --no-sandbox ...") repeats the command line; it is
        // not the reason, and its --no-sandbox flag would make every failure look like a sandbox problem.
        .filter((l) => !/^- </.test(l));
    const joined = lines.slice(0, LAUNCH_ERROR_LINES).join(" ").slice(0, LAUNCH_ERROR_CHARS);
    const text = /[.!?]$/.test(joined) ? joined : `${joined}.`;
    const reason = lines.join("\n");
    if (/sandbox/i.test(reason)) {
        return `The browser was found but its security sandbox could not start: ${text} This is usual when running as root or in a container. Run Malimbe as an ordinary user or, where the container itself is the protection, set A11Y_BROWSER_NO_SANDBOX=1.`;
    }
    if (/Executable doesn't exist|is not found at|is not installed|Unsupported chromium channel|ENOENT/i.test(raw)) {
        return `The browser is not installed where Malimbe looked: ${text} Fix: install that browser, run \`malimbeba-doctor --fix\` to install Chromium, or set A11Y_BROWSER_PATH to an installed Chrome or Edge.`;
    }
    return `The browser could not start: ${text} If a company policy blocks headless Chrome, ask IT to allow it, or set A11Y_BROWSER_PATH to a browser that is allowed.`;
}
/**
 * Really start and close the resolved browser, so "Ready" means it can run
 * (a channel that is not installed, or a policy block, shows up here).
 */
export async function probeLaunch(res, timeoutMs = BROWSER_LAUNCH_TIMEOUT_MS) {
    let pw;
    try {
        pw = await import("playwright-core");
    }
    catch {
        return { ok: false, error: "playwright-core is not installed with Malimbe, so no browser can be started." };
    }
    try {
        const browser = await pw.chromium.launch({ ...launchOptionsFrom(res), timeout: timeoutMs });
        const version = String(browser.version());
        await browser.close();
        return { ok: true, version };
    }
    catch (e) {
        return { ok: false, error: describeLaunchError(e) };
    }
}
/** resolveBrowser, then a real launch: unusable when the browser cannot start. */
export async function resolveAndProbe(opts = {}) {
    const res = await resolveBrowser(opts);
    if (!res.usable)
        return res;
    const probe = await probeLaunch(res);
    if (probe.ok)
        return { ...res, detail: `${res.detail} (started and closed: ${probe.version})` };
    return { ...res, usable: false, detail: probe.error ?? "The browser could not start." };
}
