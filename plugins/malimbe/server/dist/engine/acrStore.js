import { existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { ACR_LEVELS, decideAcr } from "./acr.js";
/**
 * ACR drafts, saved under .malimbeba/acr/<id>.json beside the audit evidence. A draft keeps
 * the per-page evidence and the reviewer's levels, never the decided rows: every load
 * decides again, so a level can only come from evidence or a reviewer's stated reason.
 */
export const ACR_SCHEMA_VERSION = 1;
const ID_PATTERN = /^[a-z0-9][a-z0-9-]{0,79}$/;
export function acrDirectory(root = process.cwd()) {
    return resolve(root, ".malimbeba", "acr");
}
export function checkAcrId(id) {
    if (!ID_PATTERN.test(id))
        throw new Error(`ACR id "${id}" must be lowercase letters, digits and dashes (up to 80).`);
    return id;
}
export function slugForAcr(title) {
    const slug = title.toLowerCase().replace(/[^a-z0-9]+/g, "-").replace(/^-+|-+$/g, "").slice(0, 60);
    return slug || "acr";
}
function pathFor(id, root) {
    return resolve(acrDirectory(root), `${checkAcrId(id)}.json`);
}
export function saveAcrDraft(draft, root = process.cwd()) {
    decideAcr({ pages: draft.pages, overrides: draft.overrides, enEdition: draft.enEdition }); // refuse to save what cannot be decided
    const path = pathFor(draft.id, root);
    mkdirSync(acrDirectory(root), { recursive: true });
    const tmp = `${path}.tmp`;
    writeFileSync(tmp, JSON.stringify(draft, null, 2) + "\n", "utf8");
    renameSync(tmp, path);
    return path;
}
export function loadAcrDraft(id, root = process.cwd()) {
    const path = pathFor(id, root);
    if (!existsSync(path))
        throw new Error(`No ACR draft "${id}" in ${acrDirectory(root)}.`);
    const draft = JSON.parse(readFileSync(path, "utf8"));
    if (draft.schemaVersion !== ACR_SCHEMA_VERSION)
        throw new Error(`ACR draft "${id}" has schema ${draft.schemaVersion}; this Malimbe reads ${ACR_SCHEMA_VERSION}.`);
    return draft;
}
export function listAcrDrafts(root = process.cwd()) {
    const dir = acrDirectory(root);
    if (!existsSync(dir))
        return [];
    return readdirSync(dir)
        .filter((f) => f.endsWith(".json") && ID_PATTERN.test(f.slice(0, -5)))
        .map((f) => loadAcrDraft(f.slice(0, -5), root))
        .map((d) => ({ id: d.id, title: d.title, updatedAt: d.updatedAt, pages: d.pages.length }))
        .sort((a, b) => b.updatedAt.localeCompare(a.updatedAt));
}
export function decideDraft(draft) {
    return decideAcr({ pages: draft.pages, overrides: draft.overrides, enEdition: draft.enEdition });
}
/** A copy of the draft with a reviewer's level set (or cleared with `null`). */
export function withAcrOverride(draft, criterion, override, now = new Date()) {
    const overrides = { ...draft.overrides };
    if (override === null)
        delete overrides[criterion];
    else {
        if (!ACR_LEVELS.includes(override.level))
            throw new Error(`"${override.level}" is not a VPAT conformance level.`);
        overrides[criterion] = { ...override, reason: override.reason.trim(), at: override.at ?? now.toISOString().slice(0, 10) };
    }
    const next = { ...draft, overrides, updatedAt: now.toISOString() };
    decideAcr({ pages: next.pages, overrides: next.overrides, enEdition: next.enEdition }); // validates criterion, level and reason
    return next;
}
/** A copy of the draft with report details changed. */
export function withAcrDetails(draft, details, now = new Date()) {
    const next = { ...draft, ...details, updatedAt: now.toISOString() };
    if (!next.title.trim() || !next.productName.trim())
        throw new Error("An ACR needs a title and a product name.");
    return next;
}
