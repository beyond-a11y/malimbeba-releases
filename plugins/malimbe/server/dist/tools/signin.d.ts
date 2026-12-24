import type { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
/** Tools that can run signed in: every one that opens a live page. */
export declare const SIGNED_IN_TOOLS: Set<string>;
/**
 * Add signed_in and keep_page_text to every tool in SIGNED_IN_TOOLS. Call before the tools are
 * registered. The tool's own handler gets its arguments without them (its schema is strict).
 */
export declare function enableSignedInAudits(server: McpServer): void;
export declare function registerSignInTool(server: McpServer): void;
