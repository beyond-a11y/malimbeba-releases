// Local licensing is a courtesy gate, not DRM: the package is inspectable and copyable.
import { verify } from "node:crypto";
import { computerFingerprint } from "./computer.js";
import { homedir } from "node:os";
import { join } from "node:path";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
const EVAL_DAYS = 30;
/** The one place to get a trial code or a plan; every licence message links here. */
export const PRODUCT_PAGE = "https://www.beyond-a11y.com/product-page/malimbe-by-beyond-a11y";
export const ACTIVATE_COMMAND = "malimbeba-license activate <validation-code>";
const PRODUCT_ID = "malimbeba";
const LICENSE_PUBLIC_KEY = `-----BEGIN PUBLIC KEY-----
MCowBQYDK2VwAyEA6KYt9e/ps3oaDkJVL8RZNzCNt4nYi1G8yUdfz7+FVSU=
-----END PUBLIC KEY-----`;
export function configDir() {
    return process.env.MALIMBEBA_CONFIG_DIR?.trim() || join(homedir(), ".malimbeba");
}
const RENEWED_FILE = "renewed-license";
/** Keep a renewed subscription code beside the one the user activated, which is never rewritten. */
export function saveRenewedCode(directory, code) {
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, RENEWED_FILE), code.trim(), "utf8");
}
/** Days a subscription code works before the license service has tied it to this computer. */
const CONFIRM_DAYS = 7;
const onAnotherComputer = (license, computer) => license.computer !== undefined && license.computer !== (computer ?? computerFingerprint(license.licenseId));
/**
 * The code the license service sent back, when it continues the same subscription and is for this
 * computer. One copied here from another computer is ignored.
 */
function laterRenewal(directory, code, options) {
    let renewed;
    try {
        renewed = readFileSync(join(directory, RENEWED_FILE), "utf8").trim();
    }
    catch {
        return code;
    }
    const current = verifyLicenseCode(code, options).license;
    const next = verifyLicenseCode(renewed, options).license;
    const continues = current?.subscription !== undefined && next?.subscription === current.subscription && next.licenseId === current.licenseId;
    if (!continues || onAnotherComputer(next, options.computer))
        return code;
    return (next.expiresAt ?? 0) >= (current.expiresAt ?? 0) ? renewed : code;
}
/** The code in force: given, from the environment, or activated; with its latest renewal. */
export function currentLicenseCode(options = {}) {
    const directory = options.directory ?? configDir();
    const code = options.licenseCode?.trim() || envLicenseCode() || savedLicenseCode(directory);
    return code ? laterRenewal(directory, code, options) : undefined;
}
/**
 * MALIMBEBA_LICENSE_KEY, unless it is no code at all. Claude Desktop fills it from the package's optional
 * "validation code" box and can pass the box's placeholder through unexpanded ("${user_config.license_key}")
 * or, on Windows, a sensitive value still encrypted ("__encrypted__:..."). Either one would otherwise win
 * over the code saved on this computer and make every tool refuse.
 */
function envLicenseCode() {
    const value = process.env.MALIMBEBA_LICENSE_KEY?.trim();
    if (!value || /^\$\{[^}]*\}$/.test(value) || value.startsWith("__encrypted__:"))
        return undefined;
    return value;
}
function savedLicenseCode(directory) {
    try {
        return readFileSync(join(directory, "license-key"), "utf8").trim() || undefined;
    }
    catch {
        return undefined;
    }
}
function firstRunTimestamp(directory, now) {
    const file = join(directory, "first-run");
    try {
        const value = Number(readFileSync(file, "utf8").trim());
        return Number.isFinite(value) && value > 0 ? value : now;
    }
    catch {
        try {
            mkdirSync(directory, { recursive: true });
            writeFileSync(file, String(now), "utf8");
        }
        catch {
            /* A read-only filesystem cannot persist the local evaluation start. */
        }
        return now;
    }
}
const DAY_MS = 86_400_000;
function activationRecord(directory) {
    try {
        const parsed = JSON.parse(readFileSync(join(directory, "license-activation.json"), "utf8"));
        return Number.isSafeInteger(parsed.acceptedAt) ? parsed : undefined;
    }
    catch {
        return undefined;
    }
}
function recordActivation(directory, licenseId, acceptedAt) {
    mkdirSync(directory, { recursive: true });
    writeFileSync(join(directory, "license-activation.json"), JSON.stringify({ licenseId, acceptedAt }), "utf8");
}
function acceptanceTime(directory, license, now) {
    const existing = activationRecord(directory);
    if (existing && existing.licenseId === license.licenseId)
        return existing.acceptedAt;
    try {
        recordActivation(directory, license.licenseId, now);
    }
    catch {
        /* A read-only filesystem cannot persist the acceptance time; the term then counts from this check. */
    }
    return now;
}
const OTHER_COMPUTER_MESSAGE = "this code was made for a different computer. Activate the code from your purchase email instead.";
export const IN_USE_MESSAGE = "this code is already in use on two computers, which is the most one code allows. To use it here, run malimbeba-license release on one of them. If you no longer have them, write to info@beyond-a11y.com. Codes for more computers: https://www.beyond-a11y.com/product-page/malimbe-by-beyond-a11y";
export function verifyLicenseCode(code, options = {}) {
    const parts = code.trim().split(".");
    if (parts.length !== 2 || !parts[0] || !parts[1]) {
        return { valid: false, reason: "The validation code format is invalid." };
    }
    try {
        const [payloadPart, signaturePart] = parts;
        const payload = JSON.parse(Buffer.from(payloadPart, "base64url").toString("utf8"));
        const signature = Buffer.from(signaturePart, "base64url");
        const publicKey = options.publicKey ?? LICENSE_PUBLIC_KEY;
        if (!verify(null, Buffer.from(payloadPart), publicKey, signature)) {
            return { valid: false, reason: "The validation code signature is not valid." };
        }
        if (payload.product !== PRODUCT_ID || typeof payload.licenseId !== "string" || !payload.licenseId) {
            return { valid: false, reason: "The validation code is for a different product or is incomplete." };
        }
        if (!Number.isSafeInteger(payload.issuedAt) || payload.issuedAt > (options.now ?? Date.now()) + 300_000) {
            return { valid: false, reason: "The validation code issue date is invalid." };
        }
        if (payload.expiresAt !== undefined && (!Number.isSafeInteger(payload.expiresAt) || payload.expiresAt <= payload.issuedAt)) {
            return { valid: false, reason: "The validation code term is invalid." };
        }
        return { valid: true, license: payload };
    }
    catch {
        return { valid: false, reason: "The validation code could not be verified." };
    }
}
export function getEntitlement(options = {}) {
    const now = options.now ?? Date.now();
    const directory = options.directory ?? configDir();
    const code = currentLicenseCode(options);
    // The trial clock starts at first use in every case, with or without a code. If it only started
    // once no code was valid, a time-limited code would be followed by a fresh 30-day trial.
    const started = firstRunTimestamp(directory, now);
    let codeProblem;
    if (code) {
        const verification = verifyLicenseCode(code, { now, publicKey: options.publicKey });
        if (verification.valid && verification.license) {
            const license = verification.license;
            if (license.expiresAt === undefined) {
                return { allowed: true, licensed: true, remainingDays: 0, message: "Paid license validated.", license };
            }
            if (license.subscription) {
                const refused = (message) => ({ allowed: false, licensed: false, remainingDays: 0, message: `Malimbe by Beyond-A11y — ${message}` });
                if (onAnotherComputer(license, options.computer))
                    return refused(OTHER_COMPUTER_MESSAGE);
                const unconfirmed = license.computer === undefined;
                const confirmBy = acceptanceTime(directory, license, now) + CONFIRM_DAYS * DAY_MS;
                if (unconfirmed && now >= confirmBy && now < license.expiresAt) {
                    return refused("this code has not been confirmed online within 7 days. Connect to the internet and start Malimbe again. On a computer that cannot connect, run malimbeba-license computer for the next step.");
                }
                if (now < license.expiresAt) {
                    const until = new Date(license.expiresAt).toISOString().slice(0, 10);
                    const days = Math.ceil((license.expiresAt - now) / DAY_MS);
                    const seat = license.seat && license.seats ? `, seat ${license.seat} of ${license.seats}` : "";
                    return {
                        allowed: true, licensed: true, remainingDays: days, license, ...(unconfirmed ? { unconfirmed } : {}),
                        message: `Subscription active${seat}. It renews by itself while your plan is paid; this code works until ${until}.`,
                    };
                }
                const ended = `Malimbe by Beyond-A11y — your subscription has ended, or its renewal could not be confirmed online. If your plan is paid, connect to the internet and start Malimbe again, or write to info@beyond-a11y.com for a new code. Plans: ${PRODUCT_PAGE}`;
                return { allowed: false, licensed: false, remainingDays: 0, message: ended };
            }
            const termEnds = acceptanceTime(directory, license, now) + (license.expiresAt - license.issuedAt);
            if (now < termEnds) {
                const termDays = Math.ceil((termEnds - now) / DAY_MS);
                return {
                    allowed: true,
                    licensed: true,
                    remainingDays: termDays,
                    message: `Paid license validated: ${termDays} day${termDays === 1 ? "" : "s"} left in your term.`,
                    license,
                };
            }
            codeProblem = "The paid license term has ended.";
        }
        else {
            codeProblem = verification.reason;
        }
    }
    const elapsedDays = Math.floor((now - started) / DAY_MS);
    const remainingDays = EVAL_DAYS - elapsedDays;
    const invalidCode = codeProblem ? ` Validation code not accepted: ${codeProblem}` : "";
    const message = remainingDays > 0
        ? `Malimbe by Beyond-A11y — 30-day trial: ${remainingDays} day${remainingDays === 1 ? "" : "s"} left.${invalidCode} A paid validation code is required after the trial. ${PRODUCT_PAGE}`
        : `Malimbe by Beyond-A11y — the 30-day trial has ended. Activate a paid validation code to continue.${invalidCode} ${PRODUCT_PAGE}`;
    return { allowed: remainingDays > 0, licensed: false, remainingDays, message };
}
/**
 * What a tool, resource or UI route answers when the entitlement does not allow use: the licence
 * message, where to get a code, and how to activate it (enterprise plan decision 3).
 */
export function licenceRequiredMessage(entitlement, where = "mcp") {
    const link = entitlement.message.includes(PRODUCT_PAGE) ? "" : ` Get a code: ${PRODUCT_PAGE}`;
    // malimbeba-ui reads the licence on every request; the MCP server reads it once, at start.
    const then = where === "ui" ? "then reload this page" : "then restart Malimbe (or your editor)";
    return `${entitlement.message}${link} To activate a code, run: ${ACTIVATE_COMMAND}, ${then}.`;
}
export function activateLicenseCode(code, options = {}) {
    const verification = verifyLicenseCode(code, { publicKey: options.publicKey, now: options.now });
    if (!verification.valid)
        return { valid: false, message: verification.reason ?? "The validation code is not valid." };
    try {
        const directory = options.directory ?? configDir();
        mkdirSync(directory, { recursive: true });
        writeFileSync(join(directory, "license-key"), code.trim(), "utf8");
        // Keeps the first date for the same license: activating again must not restart its clock.
        acceptanceTime(directory, verification.license, options.now ?? Date.now());
        return { valid: true, message: "Validation code activated for this user account." };
    }
    catch {
        return { valid: false, message: "Could not save the validation code. Check folder permissions and try again." };
    }
}
