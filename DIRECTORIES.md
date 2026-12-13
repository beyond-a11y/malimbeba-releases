# Directories where Malimbe can be listed

Findings from each directory's own documentation, fetched 2026-12-12. Each claim cites the page it came from. Where a page could not be fetched, the row says "not reachable this session" rather than guessing. Malimbe is a licensed package (free 30-day trial, then a per-seat subscription); the question for each directory is whether that fits.

## Summary

| Directory | Paid or subscription products | Metadata it needs | Submission | Status for Malimbe |
|---|---|---|---|---|
| Anthropic directory (Claude plugins) | No written rule against them; policy bars ad-driven software and other listed use cases, not paid software | `plugin.json` (`name`, `description`, `author`, `version`), README of 40+ words, LICENSE file or `license` field, privacy policy, contact, docs, test account, 3 example prompts | Manual, via developer portal; validation, security scan, human review | Listing not confirmed; see notes |
| Claude Code marketplace (this repo) | Any; it is self-hosted | `.claude-plugin/marketplace.json` | None; users add the repo | Live: `/plugin marketplace add beyond-a11y/malimbeba-releases` |
| Official MCP Registry | Yes: "supports both open-source and closed-source servers" | `server.json`; npm package with `mcpName` | `mcp-publisher` CLI with GitHub auth | Listed: `io.github.beyond-a11y/malimbe`, version 0.6.1 is latest |
| Glama | No written rule found; "Automated discovery with manual curation" | `glama.json` with `maintainers` | "Add Server" at glama.ai/mcp/servers, plus automated discovery | `glama.json` present; listing not confirmed |
| PulseMCP | Not stated | None stated | Closed: "not accepting new MCP server or client submissions right now"; points to the Official MCP Registry | Not listed (search returned no results) |
| mcp.so | No written rule; one-time $69 fee for immediate publishing | Repository URL, name | Manual form at mcp.so/submit; "Listings go live after review" | Listing not confirmed |
| Smithery | Unknown | Unknown | Unknown | Docs not reachable this session |
| skills.sh | No written rule; listing is automatic from `npx skills add` telemetry of public GitHub repos | A public GitHub repository of skills | None; automatic | Does not fit: Malimbe's Skills stay inside the licensed server |
| Tessl | No written rule; public is irreversible | `.tessl-plugin/plugin.json` with `version` and `private` | `tessl plugin publish`; "Make Public" needs approval | Not pursued; see notes |
| claudeskills.info | Not stated on reachable pages | Not stated on reachable pages | "Submit a Skill" form (loads client-side; fields not reachable this session) | Listing not confirmed |

## Anthropic directory (Claude plugins)

- Submit page: https://claude.com/docs/plugins/submit. Submission is manual through the developer portal at https://claude.ai/directory/manage ("select **Submit new**", "**Plugin bundle**"). Each version gets "automated validation and a security scan, and a person reviews a new listing before it goes live" (https://claude.com/docs/directory/publish). "Anyone on a paid Claude plan can submit" (same page).
- The repository "must be public before the listing goes live" (https://claude.com/docs/plugins/submit). This repo is public.
- Pre-submission checklist (https://claude.com/docs/plugins/pre-submission-checklist): README of at least 40 words in the plugin folder (Blocks if missing); "Add a `LICENSE` file to the plugin folder, or set `license` in `plugin.json`" (Blocks if missing); `description`, `author`, `version` in `plugin.json` (Warning if unset). The checklist does not require an open-source license. The plugin folder here has both `LICENSE` and `license` in `plugin.json`.
- Launchers: "Pin every package that a launcher runs to an exact version, such as `npx -y <package>@1.2.3`" (Blocks otherwise). `plugins/malimbe/mcp.json` pins `malimbeba@0.6.1`. "Runs a pinned npx or uvx package" is still "held for a reviewer".
- "Commit readable source instead of compiled, packed, or minified code. Code that the security scan can't read is held for a reviewer" (same checklist). The plugin ships `plugins/malimbe/server/dist`, so expect a reviewer hold.
- Anthropic Software Directory Policy (https://support.claude.com/en/articles/13145358): section 4 "Unsupported Use Cases" bars software that transfers money or executes financial transactions autonomously, AI image/video/audio generation outside design-only workflows, software that "serves advertisements, sponsored content, paid product placements, or exists primarily as an advertising or promotional vehicle", adult content, and safeguard evasion. The policy has no pricing, licensing or subscription section. Section 3 requires a privacy policy link (Malimbe has one), verified contact information, documentation, "a standard testing account with sample data for Anthropic to verify full Software functionality", and "at least three working examples of prompts or use cases".
- Anthropic Software Directory Terms (https://support.claude.com/en/articles/13145338-anthropic-software-directory-terms, dated March 16, 2026): no fees or pricing clauses found; the developer grants Anthropic a royalty-free licence to display listing descriptions and branding.
- Note for the owner: the policy's test-account requirement (3D) means Anthropic would need a validation code or an equivalent to test past the trial.

## Claude Code plugin marketplace (this repository)

- A marketplace is "a directory or repository with a `.claude-plugin/marketplace.json` file" that users register with one command (https://code.claude.com/docs/en/plugin-marketplaces). No submission or review; the owner controls the catalog. "The repository can be private".
- Allowed fields (https://code.claude.com/docs/en/plugins/marketplace-reference): top level `name`, `owner` (`name` required; `email`, `url` optional), `plugins`, `$schema`, `description`, `version`, `metadata.description`, `metadata.version`, `metadata.pluginRoot`, `forceRemoveDeletedPlugins`, `allowCrossMarketplaceDependenciesOn`, `renames`. Plugin entries: `name`, `source`, `description`, `version`, `category`, `tags`, `strict`, `relevance`, `dependencies`, `engines`, `defaultEnabled`, `displayName`, `metadata` (free-form), `headers`, `headersHelper`, plus the display fields `author`, `homepage`, `repository`, `license`, `keywords`. "Claude Code ignores an unknown top-level key or plugin-entry key rather than rejecting it", and `claude plugin validate` warns on each.

## Official MCP Registry (registry.modelcontextprotocol.io)

- "The MCP Registry supports both open-source and closed-source servers. Server developers can publish their server's metadata to the registry as long as the server's installation method is publicly available (e.g., an npm package or a Docker image on a public registry) or the server itself is publicly accessible" (https://modelcontextprotocol.io/registry/about). Private servers (private networks or private package registries) are not supported.
- Publishing (https://github.com/modelcontextprotocol/registry/blob/main/docs/modelcontextprotocol-io/quickstart.mdx): add `mcpName` to `package.json` matching the `server.json` name; for GitHub auth the name "must start with `io.github.my-username/`"; publish the package to npm; install `mcp-publisher`; `mcp-publisher login github`; `mcp-publisher publish`. npm packages must be on the public registry `https://registry.npmjs.org` (https://github.com/modelcontextprotocol/registry/blob/main/docs/modelcontextprotocol-io/package-types.mdx).
- Moderation (https://github.com/modelcontextprotocol/registry/blob/main/docs/modelcontextprotocol-io/moderation-policy.mdx): removes only "illegal content, malware, spam, and completely broken servers".
- Status: the registry API returned `io.github.beyond-a11y/malimbe` with versions 0.6.0 (published 2026-11-19) and 0.6.1 (published 2026-12-09, `isLatest: true`), both `active`. The record declares the `MALIMBEBA_LICENSE_KEY` environment variable as "Paid validation code. Not needed during the 30-day trial; required after it."

## Glama (glama.ai)

- Schema at https://glama.ai/mcp/schemas/server.json: one required property, `maintainers`, "GitHub usernames that have permission to maintain the server". This repo's `glama.json` sets `maintainers: ["beyond-a11y"]`.
- Data sources (https://glama.ai/mcp/reference): "Community submissions" through https://glama.ai/mcp/servers, "Automated discovery with manual curation", the Official MCP Registry, and the Awesome MCP Servers list. The servers page has an "Add Server" button.
- Terms of Service (https://glama.ai/policies/terms-of-service, version 7.0 effective 2026-10-07): "Registry Submissions are publicly accessible and are not treated as confidential"; "Glama is under no obligation to remove any Registry Submission"; removal requests go to support@glama.ai. No rule on paid or closed-source servers was found.
- A listing page for Malimbe was not found at the guessed URL this session.

## PulseMCP (pulsemcp.com)

- https://www.pulsemcp.com/submit: "We are not accepting new MCP server or client submissions right now"; it says to "publish it to the Official MCP Registry" and that PulseMCP will "pick it up automatically" once submissions reopen. https://www.pulsemcp.com/about: "New server submissions and listing changes are still paused while we rework how we ingest and manage listings."
- A search for "malimbe" on https://www.pulsemcp.com/servers returned "No servers found" on 2026-12-12.

## mcp.so

- Submit page https://mcp.so/submit asks for "Repository URL*" and "Name". FAQ on https://mcp.so/: "Listings go live after review." A paid option (one-time $69) is "published immediately without review" with a verified badge and priority placement. No rule on commercial or closed-source servers; the site calls itself "an independent community directory".

## Smithery (smithery.ai)

- https://smithery.ai/ was reachable (banner: "Smithery's MCP Proxy and managed identity shut down on October 31"), but every documentation URL tried returned 404 (https://smithery.ai/docs, /docs/build, /docs/build/deployments, /docs/concepts/deployments, /docs/getting_started, /docs/getting_started/quickstart_build, /docs/llms.txt, /new). Submission steps, metadata and policy: not reachable this session.

## skills.sh

- "Skills appear on the leaderboard automatically through anonymous telemetry when users run `npx skills add <owner/repo>`" (https://skills.sh/docs/faq). "The skills leaderboard ranks skills based on anonymous telemetry data collected from the `skills` CLI" (https://skills.sh/docs). No submission process; skills are hosted in GitHub repositories. Packs "let you bundle public and private skills into one shareable install command".
- No written rule on paid or closed-source skills was found, but a listing requires a public repository that `npx skills add` can install, and Malimbe's Skills are served by the licensed server and are not published as a repository of SKILL.md files. It does not fit.

## Tessl (tessl.io)

- Publish with `tessl plugin publish` or `tessl skill publish`; publishing is private by default ("only workspace members can install it"); "Tessl lints and reviews the content automatically" (https://docs.tessl.io/creating-skills-and-plugins/publish-and-update).
- Making public: in the registry select **Actions** then **Make Public**; it "needs approval first"; then set `"private": false` in `.tessl-plugin/plugin.json` and publish again. "A public plugin cannot be made private again" (same page); "Once you make a plugin public, you cannot make it private again" (https://docs.tessl.io/guides/distribute/sharing-plugins-publicly). No rule on paid or proprietary content was found.
- Publishing the Skills to Tessl would distribute their content; that conflicts with keeping them inside the licensed package. Not pursued.

## claudeskills.info

- https://claudeskills.info/submit/ shows "Submit a Skill" and "Share your Claude Skill with the community"; the form itself loads client-side and its fields were not reachable this session. https://claudeskills.info/about: listings come from "committed project snapshots, public repositories, publisher-maintained collections, and editorial research"; "Commercial relationships do not guarantee inclusion, favorable language, placement, or ranking." No open-source requirement was found on the reachable pages.
