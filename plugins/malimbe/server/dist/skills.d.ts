import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type SkillsDecryptFailure } from "./skillsCrypto.js";
import type { Entitlement } from "./trial.js";
/**
 * The Skills, served by the server instead of shipped as loose files. Their bodies are encrypted in
 * the package (owner decision, 2026-12-12: "Encrypt the blob. Give nothing away.") and can be read
 * only with the `skillsKey` that a verified validation code carries. Without one the server still
 * lists the Skills by name and says how to get a code; it never serves a body.
 */
export interface Skill {
    name: string;
    description: string;
    files: Record<string, string>;
}
export interface SkillsAccess {
    /** The decrypted Skills, or empty when locked. */
    skills: Skill[];
    /** Why no bodies are available, in plain words for the user. Absent when unlocked. */
    locked?: string;
}
export declare function skillsLockedMessage(reason: SkillsDecryptFailure, hasCode: boolean): string;
/** Opens the Skills with the key from a verified validation code. Never throws. */
export declare function unlockSkills(skillsKey: string | undefined, options?: {
    hasCode?: boolean;
}): SkillsAccess;
/** The Skills for a key, or an Error whose message says why they are locked. */
export declare function loadSkills(skillsKey?: string): Skill[];
/**
 * Registers the Skills for this run. `entitlement` is what getEntitlement() returned: its verified
 * code's `skillsKey` is the only thing that can open the Skills. Without one (no code, a code from
 * before 2026-12-12, or a key for another build) the server registers the index and placeholders
 * with a plain message, and keeps running.
 */
export declare function registerSkills(server: McpServer, entitlement?: Pick<Entitlement, "license">): void;
