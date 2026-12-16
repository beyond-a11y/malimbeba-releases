// The automatic subscription check (owner, 2026-12-15: "Automatic check for both Malimbe and Phoebe").
//
// Only a subscription code is ever checked: trials, evaluation codes and codes without a
// subscription make no request. The request holds the code and nothing else, and goes out only once
// the paid period is over (the last RENEW_WINDOW_DAYS of the code, its grace days) or later. A failed
// check changes nothing: the current code keeps working until its own end date.
import { configDir, currentLicenseCode, saveRenewedCode, verifyLicenseCode } from "./trial.js";
const RENEW_URL = "https://malimbeba-licensing-webhook.vercel.app/api/renew";
// The grace days the licensing webhook adds (licensing-webhook/lib/subscriptions.js, MALIMBE_GRACE_DAYS).
const RENEW_WINDOW_DAYS = 7;
const DAY_MS = 86_400_000;
const TIMEOUT_MS = 6000;
async function askForRenewal(code, fetcher) {
    try {
        const response = await fetcher(RENEW_URL, {
            method: "POST",
            headers: { "Content-Type": "application/json" },
            body: JSON.stringify({ code }),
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
    const paidPeriodEnds = license.expiresAt - RENEW_WINDOW_DAYS * DAY_MS;
    if (!options.force && (options.now ?? Date.now()) < paidPeriodEnds)
        return "not-needed";
    const answer = await askForRenewal(code, options.fetcher ?? fetch);
    if (answer?.status === "ended" || answer?.status === "unpaid")
        return answer.status;
    if (answer?.status !== "active" || typeof answer.code !== "string")
        return "unreachable";
    // Trust the signature, not the server: a code for another subscription, or a forged one, is refused.
    const renewed = verifyLicenseCode(answer.code, options).license;
    if (renewed?.subscription !== license.subscription)
        return "unreachable";
    try {
        saveRenewedCode(directory, answer.code);
    }
    catch {
        return "unreachable";
    }
    return "renewed";
}
