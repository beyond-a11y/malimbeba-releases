export type SkillsDecryptFailure = "no-key" | "bad-key" | "wrong-key" | "corrupt";
export type SkillsDecryptResult<T> = {
    ok: true;
    value: T;
} | {
    ok: false;
    reason: SkillsDecryptFailure;
};
/** First 8 hex characters of sha256(K). Names a key without revealing it. */
export declare function skillsKeyId(keyBytes: Buffer): string;
/**
 * Opens the envelope and parses the JSON inside. Never throws: a failure says which kind it was and
 * carries neither the key nor any plaintext.
 */
export declare function decryptSkillsBlob<T>(blobBase64: string, key: string | undefined): SkillsDecryptResult<T>;
