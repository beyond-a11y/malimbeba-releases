import { z } from "zod";
import { SKILLS_BLOB, SKILLS_INDEX } from "./generated/skillsData.js";
import { decryptSkillsBlob } from "./skillsCrypto.js";
const PRODUCT_PAGE = "https://www.beyond-a11y.com/product-page/malimbe-by-beyond-a11y";
const SUPPORT = "info@beyond-a11y.com";
export function skillsLockedMessage(reason, hasCode) {
    switch (reason) {
        case "no-key":
            return hasCode
                ? `Skills need a validation code issued after 2026-12-12; the code in use predates that and carries no Skills key. Request a reissued code at ${SUPPORT} (free for existing licence holders).`
                : `Skills need a validation code issued after 2026-12-12. Start the free 30-day trial or activate your code at ${PRODUCT_PAGE}; existing licence holders can request a reissued code at ${SUPPORT}.`;
        case "bad-key":
        case "wrong-key":
            return `The Skills key in the validation code does not match this build of Malimbe, so the Skills cannot be opened. Request a reissued code at ${SUPPORT}.`;
        case "corrupt":
            return `This copy of Malimbe has damaged Skills data. Reinstall the latest release; if that does not help, write to ${SUPPORT}.`;
    }
}
// Decrypted once per process, in memory only; keyed by the key that opened it.
let cache;
/** Opens the Skills with the key from a verified validation code. Never throws. */
export function unlockSkills(skillsKey, options = {}) {
    if (skillsKey && cache?.key === skillsKey)
        return { skills: cache.skills };
    const result = decryptSkillsBlob(SKILLS_BLOB, skillsKey);
    if (!result.ok)
        return { skills: [], locked: skillsLockedMessage(result.reason, options.hasCode ?? Boolean(skillsKey)) };
    cache = { key: skillsKey, skills: result.value };
    return { skills: result.value };
}
/** The Skills for a key, or an Error whose message says why they are locked. */
export function loadSkills(skillsKey) {
    const access = unlockSkills(skillsKey);
    if (access.locked)
        throw new Error(access.locked);
    return access.skills;
}
const mime = (path) => (path.endsWith(".md") ? "text/markdown" : "text/plain");
const skillUri = (name, path = "SKILL.md") => path === "SKILL.md" ? `a11y://skills/${name}` : `a11y://skills/${name}/${path}`;
/** SKILL.md text with a note saying where its `references/...` files live on this server. */
function skillBody(skill) {
    const refs = Object.keys(skill.files).filter((p) => p !== "SKILL.md");
    if (refs.length === 0)
        return skill.files["SKILL.md"] ?? "";
    const note = [
        "",
        "---",
        "Reference files named in this skill are MCP resources on this server:",
        ...refs.map((p) => `- \`${p}\` -> \`${skillUri(skill.name, p)}\``),
    ].join("\n");
    return `${skill.files["SKILL.md"] ?? ""}\n${note}\n`;
}
function registerIndex(server, entries) {
    server.registerResource("skills", "a11y://skills", {
        title: "Malimbe Skills (index)",
        description: "The practitioner Skills this server provides, with the resource URI of each. Read a skill before doing the kind of work it covers.",
        mimeType: "application/json",
    }, async (uri) => ({ contents: [{ uri: uri.href, mimeType: "application/json", text: JSON.stringify(entries, null, 2) }] }));
}
/** Index, one placeholder resource per Skill, and no prompts: nothing a reader could use. */
function registerLockedSkills(server, message) {
    registerIndex(server, SKILLS_INDEX.map((s) => ({ name: s.name, description: s.description, uri: skillUri(s.name), available: false, note: message })));
    for (const s of SKILLS_INDEX) {
        server.registerResource(`skill-${s.name}`, skillUri(s.name), { title: `Skill: ${s.name}`, description: s.description, mimeType: "text/plain" }, async (uri) => ({ contents: [{ uri: uri.href, mimeType: "text/plain", text: `${s.name}: not available. ${message}` }] }));
    }
}
function registerUnlockedSkills(server, skills) {
    registerIndex(server, skills.map((s) => ({
        name: s.name,
        description: s.description,
        uri: skillUri(s.name),
        references: Object.keys(s.files).filter((p) => p !== "SKILL.md").map((p) => skillUri(s.name, p)),
        available: true,
    })));
    for (const skill of skills) {
        for (const path of Object.keys(skill.files)) {
            const isMain = path === "SKILL.md";
            server.registerResource(isMain ? `skill-${skill.name}` : `skill-${skill.name}-${path.replace(/[^a-z0-9]+/gi, "-")}`, skillUri(skill.name, path), {
                title: isMain ? `Skill: ${skill.name}` : `Skill reference: ${skill.name}/${path}`,
                description: isMain ? skill.description : `Reference file for the ${skill.name} skill.`,
                mimeType: mime(path),
            }, async (uri) => ({
                contents: [{ uri: uri.href, mimeType: mime(path), text: isMain ? skillBody(skill) : skill.files[path] ?? "" }],
            }));
        }
        // Prompts let a person load a skill by name from their client's prompt or slash-command menu.
        server.registerPrompt(skill.name, {
            title: `Skill: ${skill.name}`,
            description: skill.description,
            argsSchema: { task: z.string().optional().describe("What you want done with this skill (optional).") },
        }, ({ task }) => ({
            messages: [
                {
                    role: "user",
                    content: {
                        type: "text",
                        text: `Follow this Malimbe skill.\n\n${skillBody(skill)}${task ? `\n\nTask: ${task}` : ""}`,
                    },
                },
            ],
        }));
    }
}
/**
 * Registers the Skills for this run. `entitlement` is what getEntitlement() returned: its verified
 * code's `skillsKey` is the only thing that can open the Skills. Without one (no code, a code from
 * before 2026-12-12, or a key for another build) the server registers the index and placeholders
 * with a plain message, and keeps running.
 */
export function registerSkills(server, entitlement) {
    const access = unlockSkills(entitlement?.license?.skillsKey, { hasCode: Boolean(entitlement?.license) });
    if (access.locked) {
        console.error(`Skills locked: ${access.locked}`);
        registerLockedSkills(server, access.locked);
        return;
    }
    registerUnlockedSkills(server, access.skills);
}
