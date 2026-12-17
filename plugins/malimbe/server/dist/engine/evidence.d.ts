import type { AxeRunResult } from "./axe.js";
import type { AuditReport, Severity } from "./report.js";
export type EvidenceProvenanceKind = "deployed" | "package" | "ci-build" | "pasted" | "unspecified";
export interface AuditArtifact {
    kind: EvidenceProvenanceKind;
    ref: string | null;
}
export interface EvidenceFinding {
    impact: Severity;
    ruleId: string;
    title: string;
    detail: string;
    evidence: string[];
}
export interface AuditEvidenceRecord {
    schemaVersion: number;
    auditId: string;
    reportDigest: string;
    recordedAt: string;
    policy: {
        version: string;
        fingerprint: string;
    };
    malimbebaVersion: string;
    artifact: AuditArtifact;
    report: AuditReport;
    automatedFindings: EvidenceFinding[];
}
export declare function sha256(value: unknown): string;
/** Stable identity for the executable accessibility policy, not a prose label. */
export declare function policyFingerprint(): string;
export declare function createAuditEvidence(report: AuditReport, run: AxeRunResult, artifact: AuditArtifact): AuditEvidenceRecord;
/**
 * Where audit evidence is saved: MALIMBEBA_EVIDENCE_DIR when set, else `<project>/.malimbeba/evidence`.
 */
export declare function evidenceDirectory(root?: string): string;
/** Used when the evidence folder cannot be written (a read-only project, a locked-down share). */
export declare function fallbackEvidenceDirectory(): string;
/**
 * Saves the record and returns its path. Tries the evidence folder, then the config folder's
 * evidence folder; throws only when neither can be written.
 */
export declare function persistAuditEvidence(record: AuditEvidenceRecord, root?: string): string;
export interface SavedEvidence {
    auditId: string;
    reportDigest: string;
    /** Path of the saved record; absent when it could not be saved. */
    evidenceRef?: string;
    /** "Evidence not saved: <reason>", when no folder could be written. */
    notSaved?: string;
    policy: {
        version: string;
        fingerprint: string;
    };
    malimbebaVersion: string;
}
/**
 * Saves evidence for a finished audit without ever throwing: a failure to save must not lose the
 * audit (enterprise plan decision 7). Returns the fields for the result and its Markdown line.
 */
export declare function saveAuditEvidence(record: AuditEvidenceRecord, root?: string): {
    evidence: SavedEvidence;
    markdown: string;
};
export declare function loadAuditEvidence(reference: string, root?: string): AuditEvidenceRecord;
