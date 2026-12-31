import { z } from "zod";
import { startSignIn, endSignIn, signInStatus, runSignedIn, maskToolResult, SignInError, SIGNIN_IDLE_MS, SIGNIN_WARN_MS } from "../engine/signin.js";
/** Tools that can run signed in: every one that opens a live page. */
export const SIGNED_IN_TOOLS = new Set([
    "a11y_audit_url", "a11y_crawl_audit", "a11y_audit_axe", "a11y_audit_keyboard", "a11y_audit_reading_order",
    "a11y_audit_announcements", "a11y_audit_status_messages", "a11y_detect_stack",
]);
const IDLE_MINUTES = Math.round(SIGNIN_IDLE_MS / 60_000);
const WARN_MINUTES = Math.round(SIGNIN_WARN_MS / 60_000);
const signedInArgs = {
    signed_in: z
        .boolean()
        .default(false)
        .describe("Audit as the person signed in to the window a11y_signin opened. The page must be on that site; results are masked unless keep_page_text."),
    keep_page_text: z
        .boolean()
        .default(false)
        .describe("Signed in only: keep page text, e-mail addresses, amounts and IDs in the result. For test accounts with dummy data."),
};
const SIGNED_IN_NOTE = `

Signed in (signed_in: true, after a11y_signin "start"): the page opens in the sign-in window, must be on the signed-in site, and can't navigate away from it. Links are not followed and nothing is clicked (the keyboard audit presses only Tab and Escape). Page text, e-mail addresses, phone numbers, amounts and IDs in the site's addresses are masked in the result unless keep_page_text is true.`;
/**
 * Add signed_in and keep_page_text to every tool in SIGNED_IN_TOOLS. Call before the tools are
 * registered. The tool's own handler gets its arguments without them (its schema is strict).
 */
export function enableSignedInAudits(server) {
    const original = server.registerTool.bind(server);
    server.registerTool = (name, config, handler) => {
        if (!SIGNED_IN_TOOLS.has(name))
            return original(name, config, handler);
        const withArgs = { ...config, description: `${config.description ?? ""}${SIGNED_IN_NOTE}`, inputSchema: { ...(config.inputSchema ?? {}), ...signedInArgs } };
        return original(name, withArgs, async (args, extra) => {
            const { signed_in, keep_page_text, ...rest } = (args ?? {});
            if (signed_in !== true)
                return handler(rest, extra);
            try {
                return await runSignedIn({ keepPageText: keep_page_text === true }, async () => maskToolResult(await handler(rest, extra)));
            }
            catch (e) {
                if (e instanceof SignInError)
                    return { content: [{ type: "text", text: e.message }], isError: true };
                throw e;
            }
        });
    };
}
const InputSchema = z
    .object({
    action: z.enum(["start", "status", "end"]).describe("'start' opens the sign-in window on url; 'status' says whether one is open; 'end' closes it and the sign-in with it."),
    url: z.string().min(1).optional().describe("start only: the site's sign-in page (or any page of the site), http(s)."),
})
    .strict();
export function registerSignInTool(server) {
    server.registerTool("a11y_signin", {
        title: "Sign in to a site for signed-in audits",
        description: `Open a visible Malimbe browser window so the person can sign in to a site themselves, then audit its signed-in pages with signed_in: true on a11y_audit_url, a11y_crawl_audit, a11y_audit_axe, a11y_audit_keyboard, a11y_audit_reading_order, a11y_audit_announcements, a11y_audit_status_messages or a11y_detect_stack.

Never ask the person for a password or a code, and never try to sign in for them: they sign in in the window, two-step codes included. The window opens on the computer running Malimbe and starts empty (not the person's own browser). The sign-in lives only in that window's memory: Malimbe saves no session, and no result carries it. It covers one site (the address's domain and its subdomains). It ends with action 'end', after ${IDLE_MINUTES} minutes unused (a notice in the window offers to stay signed in ${WARN_MINUTES} minutes before), when the window is closed, or when Malimbe stops.

Signed-in audits open pages as the person: the page's own scripts run, so opening a page has its usual effects (a message marked read, a profile view). Malimbe follows no links and clicks nothing (the keyboard audit presses only Tab and Escape). Results are masked (page text, e-mail addresses, phone numbers, amounts, IDs in the site's addresses) unless keep_page_text is true, which is for test accounts with dummy data.

Args:
  - action ('start'|'status'|'end').
  - url (string, start only): the site's sign-in page.

Returns: { active, site?, startedAt?, minutesUntilIdleEnd?, endsAt?, endingSoon?, replaced?, note? }.`,
        inputSchema: InputSchema.shape,
        annotations: { readOnlyHint: false, destructiveHint: false, idempotentHint: false, openWorldHint: true },
    }, async (args) => {
        const { action, url } = InputSchema.parse(args);
        try {
            if (action === "start") {
                if (!url)
                    return { content: [{ type: "text", text: "Give url: the site's sign-in page." }], isError: true };
                const started = await startSignIn(url);
                const status = signInStatus();
                const lines = [
                    `A Malimbe window is open on ${started.url}. Sign in there yourself (Malimbe never asks for your password). Then run the audit with signed_in: true; it covers ${started.site} and its subdomains.`,
                    started.replaced ? `The sign-in to ${started.replaced} was ended first: one site at a time.` : "",
                    started.note ?? "",
                    `The sign-in ends with a11y_signin "end", after ${IDLE_MINUTES} minutes unused (a notice in the window lets you stay signed in), when you close the window, or when Malimbe stops.`,
                ].filter(Boolean);
                return { content: [{ type: "text", text: lines.join("\n\n") }], structuredContent: { ...status, ...(started.replaced ? { replaced: started.replaced } : {}), ...(started.note ? { note: started.note } : {}) } };
            }
            if (action === "end") {
                const was = signInStatus();
                const ended = await endSignIn();
                return { content: [{ type: "text", text: ended ? `Signed out: the window for ${was.site} is closed and its sign-in is gone.` : "No sign-in window was open." }], structuredContent: { active: false } };
            }
            const status = signInStatus();
            return {
                content: [{ type: "text", text: status.active ? `Signed-in window open for ${status.site}; it ends after ${status.minutesUntilIdleEnd} more minute(s) unused.` : "No sign-in window is open." }],
                structuredContent: status,
            };
        }
        catch (e) {
            if (e instanceof SignInError)
                return { content: [{ type: "text", text: e.message }], isError: true };
            throw e;
        }
    });
}
