import { existsSync, mkdirSync, readFileSync, readdirSync, statSync, writeFileSync } from "node:fs";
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
// The static rule count of every release that did not record `ruleIds` in its results.
const RULES_BEFORE_RULE_IDS = 19;
/** Why a saved audit can't stand for "no defect found": it left findings out. */
function leftFindingsOut(urlJson) {
    const r = (urlJson.result ?? urlJson);
    const standards = r.standards;
    if (standards?.wcag === false && (standards.leftOut > 0 || standards.reviewLeftOut > 0))
        return "with WCAG turned off";
    const checked = r.summary?.rulesChecked;
    const axeRules = r.axe?.rulesRun ?? 0;
    if (r.ruleIds || (typeof checked === "number" && checked - axeRules < RULES_BEFORE_RULE_IDS))
        return "with rule_ids";
    return undefined;
}
/** The same page, give or take http/https, "www.", a trailing slash or a fragment. */
function samePage(a, b) {
    const plain = (url) => {
        if (!URL.canParse(url))
            return url;
        const u = new URL(url);
        return `${u.host.replace(/^www\./, "")}${u.pathname.replace(/\/+$/, "")}${u.search}`;
    };
    return plain(a) === plain(b);
}
export const TOOL_FILES = {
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
        const why = leftFindingsOut(url);
        if (why) {
            throw new Error(`${key}__${TOOL_FILES.audit}.json in ${folder} was saved ${why}, so findings are missing from it. Run ${TOOL_FILES.audit} again without rule_ids and with wcag true.`);
        }
        const audited = [url.url, url.finalUrl].filter((u) => typeof u === "string");
        const samePageFile = (tool) => {
            const json = file(tool);
            const tested = json?.url;
            if (typeof tested === "string" && audited.length && !audited.some((u) => samePage(u, tested))) {
                throw new Error(`${key}__${tool}.json tested ${tested}, but ${key}__${TOOL_FILES.audit}.json audited ${audited[audited.length - 1]}.`);
            }
            return json;
        };
        const kb = samePageFile(TOOL_FILES.keyboard);
        const ro = samePageFile(TOOL_FILES.readingOrder);
        const sm = samePageFile(TOOL_FILES.statusMessages);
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
/** Write one page's evidence so loadAcrEvidence reads it back. A check that did not run says so, replacing any earlier result. */
export function saveAcrEvidence(dir, key, page, testedAt) {
    mkdirSync(dir, { recursive: true });
    const save = (tool, json) => writeFileSync(resolve(dir, `${key}__${tool}.json`), JSON.stringify(json, null, 2) + "\n", "utf8");
    const notRun = { error: "did not run" };
    save(TOOL_FILES.audit, { ...(page.audit ?? { ok: false }), finalUrl: page.url, testedAt });
    save(TOOL_FILES.keyboard, page.keyboard ?? notRun);
    save(TOOL_FILES.readingOrder, page.readingOrder ?? notRun);
    save(TOOL_FILES.statusMessages, page.statusMessages ?? notRun);
}
/** When saved results were tested. A file without `testedAt` is never given a date it does not record. */
export function savedTestDate(dir, keys) {
    const files = keys.map((key) => resolve(dir, `${key}__${TOOL_FILES.audit}.json`));
    const dates = files.map((file) => /^\d{4}-\d{2}-\d{2}/.exec(String(readJson(file)?.testedAt))?.[0]);
    if (dates.every((d) => !!d)) {
        const sorted = [...dates].sort();
        const [first, last] = [sorted[0], sorted[sorted.length - 1]];
        return first === last ? first : `${first} to ${last}`;
    }
    const changed = files.map((file) => statSync(file).mtime.toISOString().slice(0, 10)).sort();
    return `not recorded in the saved results (files last changed ${changed[changed.length - 1]})`;
}
