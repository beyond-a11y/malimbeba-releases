// The automatic subscription check (owner, 2026-12-15: "Automatic check for both Malimbe and Phoebe").
//
// Only a subscription code is ever checked: trials, evaluation codes and codes without a
// subscription make no request. The request holds the code and a fingerprint of this computer
// (computer.ts), because one code works on up to two computers. It goes out when the code is new here, and
// then only once the paid period is over (the last RENEW_WINDOW_DAYS of the code, its grace days). A failed
// check changes nothing: the current code keeps working until its own end date.
// MALIMBEBA_NO_RENEWAL=1 turns the check off; a new code then has to be activated by hand.
import { outboundFetch } from "./engine/outbound.js";
import { rmSync } from "node:fs";
import { join } from "node:path";
import { computerFingerprint } from "./computer.js";
import { configDir, currentLicenseCode, getEntitlement, IN_USE_MESSAGE, saveRenewedCode, verifyLicenseCode } from "./trial.js";
const RENEW_URL = "https://malimbeba-licensing-webhook.vercel.app/api/renew";
// The grace days the licensing webhook adds (licensing-webhook/lib/subscriptions.js, MALIMBE_GRACE_DAYS).
const RENEW_WINDOW_DAYS = 7;
const DAY_MS = 86_400_000;
const TIMEOUT_MS = 6000;
async function askLicenseService(request, fetcher = outboundFetch) {
    try {
        const response = await fetcher(RENEW_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify(request),
            redirect: "error",
            signal: AbortSignal.timeout(TIMEOUT_MS),
        });
        return response.ok ? (await response.json()) : undefined;
    }
    catch {
        return undefined; // Offline, blocked or slow. The caller reports "unreachable".
    }
}
export async function renewSubscription(options = {}) {
    const directory = options.directory ?? configDir();
    const code = currentLicenseCode(options);
    const license = code ? verifyLicenseCode(code, options).license : undefined;
    if (!code || !license?.subscription || license.expiresAt === undefined)
        return "not-needed";
    const computer = options.computer ?? computerFingerprint(license.licenseId);
    const paidPeriodEnds = license.expiresAt - RENEW_WINDOW_DAYS * DAY_MS;
    if (!options.force && license.computer === computer && (options.now ?? Date.now()) < paidPeriodEnds)
        return "not-needed";
    if (process.env["MALIMBEBA_NO_RENEWAL"] === "1")
        return "turned-off";
    const answer = await askLicenseService({ code, computer }, options.fetcher);
    if (answer?.status === "ended" || answer?.status === "unpaid" || answer?.status === "in-use")
        return answer.status;
    if (answer?.status !== "active" || typeof answer.code !== "string")
        return "unreachable";
    // Trust the signature, not the server: a code for another subscription, or a forged one, is refused.
    const renewed = verifyLicenseCode(answer.code, options).license;
    if (renewed?.subscription !== license.subscription || renewed.licenseId !== license.licenseId)
        return "unreachable";
    try {
        saveRenewedCode(directory, answer.code);
    }
    catch {
        return "unreachable";
    }
    return "renewed";
}
/** Frees this computer's seat and removes its license, so the code can be activated on another one. */
export async function releaseComputer(options = {}) {
    const directory = options.directory ?? configDir();
    const code = currentLicenseCode(options);
    const license = code ? verifyLicenseCode(code, options).license : undefined;
    if (!code || !license?.subscription)
        return "not-needed";
    const computer = options.computer ?? computerFingerprint(license.licenseId);
    const answer = await askLicenseService({ code, computer, release: true }, options.fetcher);
    if (answer?.status === "in-use")
        return "in-use";
    if (answer?.status !== "released")
        return "unreachable";
    for (const file of ["license-key", "renewed-license"])
        rmSync(join(directory, file), { force: true });
    return "released";
}
/** The code for a computer that cannot connect, fetched from one that can. */
export async function codeForComputer(code, computer, fetcher) {
    const answer = await askLicenseService({ code, computer }, fetcher);
    if (answer?.status !== "active" || typeof answer.code !== "string")
        return { status: String(answer?.status ?? "unreachable") };
    return { status: "active", code: answer.code };
}
/**
 * The entitlement to start with, after the online check where one is due: what the MCP server and
 * malimbeba-ui both use. A code that still covers this computer starts at once and is checked in the
 * background. Otherwise the check runs first, so a paid plan whose stored code has ended is renewed
 * instead of refused, and a code already in use on two other computers is refused with that reason.
 */
export async function checkEntitlement(options = {}) {
    const entitlement = getEntitlement(options);
    if (entitlement.allowed && !entitlement.unconfirmed) {
        void renewSubscription(options).catch(() => undefined);
        return entitlement;
    }
    const outcome = await renewSubscription(options);
    if (outcome === "in-use")
        return { ...entitlement, allowed: false, message: `Malimbe by Beyond-A11y — ${IN_USE_MESSAGE}` };
    return outcome === "renewed" ? getEntitlement(options) : entitlement;
}
