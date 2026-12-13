// Decrypts the Skills envelope that scripts/embed-skills.mjs builds. The layout is documented in
// scripts/skills-envelope.mjs; keep the two in step.
//
// Owner decision (2026-12-12): "Encrypt the blob. Give nothing away." The server holds no key. The
// only key it ever sees is the `skillsKey` in a validation code whose Ed25519 signature verified
// (src/trial.ts), so the Skills are readable only with a code issued after this change.
import { createDecipheriv, createHash } from "node:crypto";
import { gunzipSync } from "node:zlib";
const MAGIC = "MLSK";
const FORMAT_VERSION = 1;
const HEADER_LENGTH = 21; // magic 4 + version 1 + keyId 4 + iv 12
const TAG_LENGTH = 16;
/** First 8 hex characters of sha256(K). Names a key without revealing it. */
export function skillsKeyId(keyBytes) {
    return createHash("sha256").update(keyBytes).digest("hex").slice(0, 8);
}
function parseKey(key) {
    if (!key)
        return undefined;
    const raw = Buffer.from(key, "base64url");
    return raw.length === 32 ? raw : undefined;
}
/**
 * Opens the envelope and parses the JSON inside. Never throws: a failure says which kind it was and
 * carries neither the key nor any plaintext.
 */
export function decryptSkillsBlob(blobBase64, key) {
    if (!key)
        return { ok: false, reason: "no-key" };
    const k = parseKey(key);
    if (!k)
        return { ok: false, reason: "bad-key" };
    const envelope = Buffer.from(blobBase64, "base64");
    if (envelope.length < HEADER_LENGTH + TAG_LENGTH ||
        envelope.subarray(0, 4).toString("latin1") !== MAGIC ||
        envelope[4] !== FORMAT_VERSION) {
        return { ok: false, reason: "corrupt" };
    }
    const header = envelope.subarray(0, HEADER_LENGTH);
    if (header.subarray(5, 9).toString("hex") !== skillsKeyId(k))
        return { ok: false, reason: "wrong-key" };
    try {
        const decipher = createDecipheriv("aes-256-gcm", k, header.subarray(9, 21));
        decipher.setAAD(header);
        decipher.setAuthTag(envelope.subarray(HEADER_LENGTH, HEADER_LENGTH + TAG_LENGTH));
        const plaintext = Buffer.concat([decipher.update(envelope.subarray(HEADER_LENGTH + TAG_LENGTH)), decipher.final()]);
        return { ok: true, value: JSON.parse(gunzipSync(plaintext).toString("utf8")) };
    }
    catch {
        // A key with the right id but the wrong bytes fails the GCM tag check; so does a damaged blob.
        return { ok: false, reason: "wrong-key" };
    }
}
