import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import type { AuditResult } from "../types.js";
/** Markup, audited as a11y_audit_html does. */
export declare function runHtmlAudit(html: string, ruleIds?: string[]): AuditResult;
export declare function registerAuditTool(server: McpServer): void;
