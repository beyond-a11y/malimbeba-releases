import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { isAbsolute, relative, resolve } from "node:path";
import { EVIDENCE_SCHEMA_VERSION, POLICY_VERSION, SERVER_VERSION } from "../constants.js";
import { ENFORCEMENT_PRINCIPLES, NON_NEGOTIABLES, PROVENANCE_TIERS, REQUIRED_GATES, RISK_TIERS } from "../policy/policy.js";
import { configDir } from "../trial.js";
function canonical(value) {
    if (value === null || typeof value !== "object")
        return JSON.stringify(value);
    if (Array.isArray(value))
        return `[${value.map(canonical).join(",")}]`;
    const object = value;
    return `{${Object.keys(object).sort().map((key) => `${JSON.stringify(key)}:${canonical(object[key])}`).join(",")}}`;
}
export function sha256(value) {
    return createHash("sha256").update(canonical(value)).digest("hex");
}
/** Stable identity for the executable accessibility policy, not a prose label. */
export function policyFingerprint() {
    return sha256({ policyVersion: POLICY_VERSION, enforcement: ENFORCEMENT_PRINCIPLES, nonNegotiables: NON_NEGOTIABLES, gates: REQUIRED_GATES, tiers: RISK_TIERS, provenance: PROVENANCE_TIERS });
}
function findingsFrom(run) {
    // An EN 301 549-only report leaves some findings out; the release gate still has to see them.
    const axeFindings = (run.allViolations ?? run.violations).map((violation) => ({
        impact: violation.impact,
        ruleId: violation.id,
        title: violation.help,
        detail: violation.nodes.map((node) => node.failureSummary).filter(Boolean).join(" "),
        evidence: violation.nodes.map((node) => node.html),
        criteria: violation.criteria,
    }));
    const patternFindings = run.patternGaps.map((gap) => ({
        impact: "moderate",
        ruleId: `pattern-${gap.component.replace(/\s+/g, "-")}`,
        title: `${gap.component} pattern contract gap`,
        detail: gap.missing.join(", "),
        evidence: [gap.selector],
        criteria: [],
    }));
    return [...axeFindings, ...patternFindings];
}
export function createAuditEvidence(report, run, artifact) {
    const payload = {
        schemaVersion: EVIDENCE_SCHEMA_VERSION,
        policy: { version: POLICY_VERSION, fingerprint: policyFingerprint() },
        malimbebaVersion: SERVER_VERSION,
        artifact,
        report,
        automatedFindings: findingsFrom(run),
    };
    const digest = sha256(payload);
    return { ...payload, auditId: digest, reportDigest: digest, recordedAt: new Date().toISOString() };
}
/**
 * Where audit evidence is saved: MALIMBEBA_EVIDENCE_DIR when set, else `<project>/.malimbeba/evidence`.
 */
export function evidenceDirectory(root = process.cwd()) {
    const override = process.env.MALIMBEBA_EVIDENCE_DIR?.trim();
    return override ? resolve(override) : resolve(root, ".malimbeba", "evidence");
}
/** Used when the evidence folder cannot be written (a read-only project, a locked-down share). */
export function fallbackEvidenceDirectory() {
    return resolve(configDir(), "evidence");
}
function writeRecord(directory, record) {
    const path = resolve(directory, `${record.auditId}.json`);
    mkdirSync(directory, { recursive: true });
    if (!existsSync(path))
        writeFileSync(path, JSON.stringify(record, null, 2) + "\n", "utf8");
    return path;
}
function failureReason(directory, error) {
    const code = error?.code;
    return `could not write to ${directory}${code ? ` (${code})` : ""}`;
}
/**
 * Saves the record and returns its path. Tries the evidence folder, then the config folder's
 * evidence folder; throws only when neither can be written.
 */
export function persistAuditEvidence(record, root = process.cwd()) {
    const primary = evidenceDirectory(root);
    try {
        return writeRecord(primary, record);
    }
    catch (first) {
        const fallback = fallbackEvidenceDirectory();
        if (fallback === primary)
            throw new Error(failureReason(primary, first));
        try {
            return writeRecord(fallback, record);
        }
        catch (second) {
            throw new Error(`${failureReason(primary, first)} or ${failureReason(fallback, second).replace("could not write to ", "")}`);
        }
    }
}
/**
 * Saves evidence for a finished audit without ever throwing: a failure to save must not lose the
 * audit (enterprise plan decision 7). Returns the fields for the result and its Markdown line.
 */
export function saveAuditEvidence(record, root = process.cwd()) {
    const base = { auditId: record.auditId, reportDigest: record.reportDigest, policy: record.policy, malimbebaVersion: record.malimbebaVersion };
    try {
        const evidenceRef = persistAuditEvidence(record, root);
        return { evidence: { ...base, evidenceRef }, markdown: `**Evidence:** \`${evidenceRef}\` · audit ID \`${record.auditId}\`` };
    }
    catch (error) {
        const notSaved = `Evidence not saved: ${error instanceof Error ? error.message : String(error)}.`;
        return {
            evidence: { ...base, notSaved },
            markdown: `**${notSaved}** Audit ID \`${record.auditId}\`. The results above are complete; to keep evidence, set MALIMBEBA_EVIDENCE_DIR to a folder you can write to.`,
        };
    }
}
export function loadAuditEvidence(reference, root = process.cwd()) {
    const path = resolve(root, reference);
    const allowed = [evidenceDirectory(root), resolve(root, ".malimbeba", "evidence"), fallbackEvidenceDirectory()];
    const inside = allowed.some((directory) => {
        const relation = relative(directory, path);
        return relation !== "" && !relation.startsWith("..") && !isAbsolute(relation);
    });
    if (!inside)
        throw new Error("Evidence reference must be stored under .malimbeba/evidence (or MALIMBEBA_EVIDENCE_DIR, or the Malimbe config folder's evidence folder).");
    const record = JSON.parse(readFileSync(path, "utf8"));
    const payload = {
        schemaVersion: record.schemaVersion,
        policy: record.policy,
        malimbebaVersion: record.malimbebaVersion,
        artifact: record.artifact,
        report: record.report,
        automatedFindings: record.automatedFindings,
    };
    if (record.schemaVersion !== EVIDENCE_SCHEMA_VERSION || record.auditId !== sha256(payload) || record.reportDigest !== record.auditId) {
        throw new Error("Evidence integrity check failed.");
    }
    return record;
}
