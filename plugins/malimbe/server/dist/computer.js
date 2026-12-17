// Tells one computer from another, so a subscription code can be held to two (owner, 2026-12-17).
//
// Uses the id the operating system already gives each install. It never leaves the computer: what is
// sent is a SHA-256 hash of that id with the license id, which differs for every license.
import { execFileSync } from "node:child_process";
import { createHash } from "node:crypto";
import { readFileSync } from "node:fs";
import { hostname } from "node:os";
import { join } from "node:path";
const LOOKUP_TIMEOUT_MS = 5000;
function run(file, args) {
    return execFileSync(file, args, { encoding: "utf8", timeout: LOOKUP_TIMEOUT_MS, windowsHide: true, stdio: ["ignore", "pipe", "ignore"] });
}
function windowsId() {
    const reg = join(process.env["SystemRoot"] ?? "C:\\Windows", "System32", "reg.exe");
    return run(reg, ["query", "HKLM\\SOFTWARE\\Microsoft\\Cryptography", "/v", "MachineGuid", "/reg:64"]).match(/MachineGuid\s+REG_SZ\s+(\S+)/)?.[1];
}
function macId() {
    return run("/usr/sbin/ioreg", ["-rd1", "-c", "IOPlatformExpertDevice"]).match(/"IOPlatformUUID"\s*=\s*"([^"]+)"/)?.[1];
}
function systemId() {
    try {
        const id = process.platform === "win32" ? windowsId()
            : process.platform === "darwin" ? macId()
                : readFileSync("/etc/machine-id", "utf8").trim();
        if (id)
            return id;
    }
    catch {
        /* Blocked by policy, or a container without one: the computer's name is the next best thing. */
    }
    return `name:${hostname().toLowerCase()}`;
}
let cached;
export function computerFingerprint(licenseId) {
    cached ??= systemId();
    return createHash("sha256").update(`malimbeba:${licenseId}:${cached}`).digest("hex");
}
