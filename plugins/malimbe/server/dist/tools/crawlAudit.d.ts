import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { type RenderPreference } from "../engine/fetch.js";
/** A crawl, audited and aggregated as a11y_crawl_audit does. */
export declare function runCrawlAudit(url: string, maxPages: number, render: RenderPreference, ruleIds?: string[]): Promise<{
    payload: {
        start: string;
        aggregate: import("../format.js").CrawlAggregate;
        stack: import("../engine/stack.js").CrawlStackSummary;
        humanChecks: import("../types.js").HumanCheck[];
        pages: {
            url: string;
            status: number;
            ok: boolean;
            error?: string;
            renderMode?: import("../engine/render.js").RenderMode;
            result?: import("../types.js").AuditResult;
            finalUrl?: string;
        }[];
    };
    markdown: string;
}>;
export declare function registerCrawlAuditTool(server: McpServer): void;
