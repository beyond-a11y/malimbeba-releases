import { existsSync, readFileSync, readdirSync } from "node:fs";
import { resolve } from "node:path";
const asArray = (v) => (Array.isArray(v) ? v : []);
export function auditEvidence(urlJson) {
    if (urlJson.ok === false)
        return undefined;
    const r = (urlJson.result ?? urlJson);
    if (!Array.isArray(r.findings))
        return undefined;
    return {
        findings: asArray(r.findings),
        review: asArray(r.review),
        ...(r.facts ? { facts: r.facts } : {}),
        ...(r.axe ? { axe: r.axe } : {}),
    };
}
export function keyboardEvidence(j) {
    if (j.error || typeof j.expectedCount !== "number")
        return undefined;
    return {
        findings: asArray(j.findings),
        incomplete: j.incomplete === true,
        expectedCount: j.expectedCount,
        reachedCount: Number(j.reachedCount ?? 0),
    };
}
export function findingsEvidence(j) {
    if (j.error || !Array.isArray(j.findings))
        return undefined;
    return { findings: asArray(j.findings) };
}
const TOOL_FILES = {
    audit: "a11y_audit_url",
    keyboard: "a11y_audit_keyboard",
    readingOrder: "a11y_audit_reading_order",
    statusMessages: "a11y_audit_status_messages",
};
function readJson(path) {
    return existsSync(path) ? JSON.parse(readFileSync(path, "utf8")) : undefined;
}
/**
 * Load page evidence from a folder of saved results named `<page>__<tool>.json`.
 * `pages` gives the order and the display name; when omitted, every page that has an
 * a11y_audit_url file is used, in name order.
 */
export function loadAcrEvidence(dir, pages) {
    const folder = resolve(dir);
    const keys = pages ?? readdirSync(folder)
        .filter((f) => f.endsWith(`__${TOOL_FILES.audit}.json`))
        .map((f) => ({ key: f.slice(0, -`__${TOOL_FILES.audit}.json`.length) }))
        .sort((a, b) => a.key.localeCompare(b.key));
    if (!keys.length)
        throw new Error(`No <page>__${TOOL_FILES.audit}.json results in ${folder}.`);
    return keys.map(({ key, name }) => {
        const file = (tool) => readJson(resolve(folder, `${key}__${tool}.json`));
        const url = file(TOOL_FILES.audit);
        if (!url)
            throw new Error(`Missing ${key}__${TOOL_FILES.audit}.json in ${folder}.`);
        const kb = file(TOOL_FILES.keyboard);
        const ro = file(TOOL_FILES.readingOrder);
        const sm = file(TOOL_FILES.statusMessages);
        const audit = auditEvidence(url);
        const keyboard = kb && keyboardEvidence(kb);
        const readingOrder = ro && findingsEvidence(ro);
        const statusMessages = sm && findingsEvidence(sm);
        return {
            name: name ?? key.replace(/-/g, " "),
            url: String(url.finalUrl ?? url.url ?? key),
            ...(audit ? { audit } : {}),
            ...(keyboard ? { keyboard } : {}),
            ...(readingOrder ? { readingOrder } : {}),
            ...(statusMessages ? { statusMessages } : {}),
        };
    });
}
