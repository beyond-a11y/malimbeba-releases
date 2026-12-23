import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type RenderPreference } from "../engine/fetch.js";
import type { RenderMode } from "../engine/render.js";
import type { AuditResult } from "../types.js";
import { type Standards } from "../rules/standards.js";
export type UrlAuditRun = {
    ok: false;
    message: string;
    payload: {
        url: string;
        finalUrl: string;
        status: number;
        ok: false;
        error?: string;
    };
} | {
    ok: true;
    markdown: string;
    payload: {
        url: string;
        finalUrl: string;
        status: number;
        ok: true;
        renderMode: RenderMode;
        degradedReason?: string;
        result: AuditResult;
    };
};
/** One page, audited as a11y_audit_url does. */
export declare function runUrlAudit(url: string, render: RenderPreference, ruleIds?: string[], standards?: Standards): Promise<UrlAuditRun>;
export declare function registerAuditUrlTool(server: McpServer): void;
