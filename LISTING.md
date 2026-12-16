# Malimbe by Beyond A11y: plans and seats

Malimbe is a licensed accessibility toolkit for coding agents, sold as a per-seat subscription after a free 30-day trial.

## What Malimbe does

Malimbe builds accessible components and audits pages against WCAG 2.2 Level A and AA from inside your coding agent (Claude Code, Claude Desktop, VS Code with GitHub Copilot, Cursor, and any MCP client). It includes axe-core and static audits, site crawls, platform and overlay detection, keyboard, reading-order, accessible-name and status-message checks, accessible component and UX guidance, accessibility-primed prompt builders, unhosted demo audits, the release gate, the component library manifest, and practitioner Skills served by the server. It runs locally and audits only the URLs or code you give it. Malimbe is rules-based: automated checks are necessary but not sufficient, and keyboard flows, screen-reader output and cognitive clarity still need manual, persona-based testing.

Full tool list: [README.md](README.md#tools). Accessibility Conformance Report for Malimbe's own interfaces: https://beyond-a11y.github.io/malimbeba-releases/acr/

## Plans

Prices and plan names below are as shown on the product page on 2026-12-12. The product page is the source of truth; check it before buying.

| Plan (as named on the product page) | Price | Billing | Seats |
|---|---|---|---|
| Developer (Monthly) | $29 per month | Monthly | 1 seat |
| Developer (Annual) | $290 per year (two months free) | Yearly | 1 seat |
| Enterprise (25 seats, annual) | $14,700 per year ($49 per seat per month) | Yearly | 25 seats; volume pricing on request |

Every plan starts with the free 30-day trial: no account and no card. The Skills also need a validation code, which is free for the trial ($0 order on the product page). The 30 days begin the first time Malimbe runs. After the trial, Malimbe needs a paid validation code to run; the code is emailed after checkout.

Buy a seat: https://www.beyond-a11y.com/product-page/malimbe-by-beyond-a11y

The plans page (https://www.beyond-a11y.com/pricing-plans/plans-pricing) lists the same three plans under the same names and prices (renamed to match on 2026-12-13).

## Buying seats

- **For yourself.** Choose Developer (Monthly) or Developer (Annual) on the [product page](https://www.beyond-a11y.com/product-page/malimbe-by-beyond-a11y). After checkout the activation code arrives by email. Set it as `MALIMBEBA_LICENSE_KEY` (see [plugins/malimbe/README.md](plugins/malimbe/README.md#configuration)).
- **For someone else.** Each Developer plan is one seat. Complete checkout on the [product page](https://www.beyond-a11y.com/product-page/malimbe-by-beyond-a11y); the activation code is emailed after checkout, and the person who will use Malimbe enters it as `MALIMBEBA_LICENSE_KEY` on their machine.
- **For a team.** Enterprise (25 seats, annual) is $14,700 per year, which is $49 per seat per month billed yearly, on the [product page](https://www.beyond-a11y.com/product-page/malimbe-by-beyond-a11y). For a different seat count or volume pricing, contact info@beyond-a11y.com or (833) 239-6632.

## What Malimbe adds beyond generic accessibility skills

A generic coding-agent accessibility skill (for example a Markdown file of WCAG guidance) tells the agent what the rules are. Malimbe runs checks and returns evidence from inside the agent:

- **Real-browser audits.** `a11y_audit_axe` runs axe-core against WCAG 2.2 Level A and AA on a live URL; `a11y_audit_url` and `a11y_audit_html` audit URLs and HTML with Malimbe's own rules; `a11y_crawl_audit` crawls and audits a site (up to 20 pages).
- **Checks a static skill cannot run.** `a11y_audit_keyboard` walks a URL by keyboard and reports reachability, traps and focus order; `a11y_audit_reading_order` compares DOM order with visual reading order; `a11y_audit_announcements` reviews accessible names and states in the browser accessibility tree; `a11y_audit_status_messages` watches for un-announced content changes (WCAG 4.1.3).
- **Where the fix belongs.** `a11y_detect_stack` detects a page's platform, framework, widgets and overlays.
- **Pre-production code.** `a11y_audit_demo` audits unhosted component code via a local demo page.
- **Governance.** `a11y_release_gate` evaluates a release gate with hash-verified audit evidence; `a11y_manifest_record`, `a11y_library_status` and `a11y_consistency_check` maintain a component library manifest and cross-component consistency.
- **Build guidance and prompts.** `a11y_component_guidance` (ARIA Authoring Practices), `a11y_ux_guidance`, `a11y_checklist`, `a11y_build_prompt`, `a11y_build_handoff_spec` and `a11y_build_audit_prompt`.
- **Practitioner Skills served by the server.** Skills for auditing, component authoring, release governance, UI design, UX practices and audit reporting come from the Malimbe server itself, so the agent reads the version that matches the install. They are part of the licensed package and are not distributed separately.

Malimbe's own interfaces are covered by a public [Accessibility Conformance Report (VPAT 2.5, WCAG edition)](https://beyond-a11y.github.io/malimbeba-releases/acr/).

## Start the free 30-day trial

Install from any of the directories below. No account and no card; the trial starts at first launch. Trial page: https://www.beyond-a11y.com/tools-and-tips

| Where | How |
|---|---|
| VS Code (GitHub Copilot) | Add `npx -y malimbeba@0.7.0` as an MCP server |
| Claude Code | `/plugin marketplace add beyond-a11y/malimbeba-releases` then `/plugin install malimbe@beyond-a11y` |
| Claude Desktop | Download `malimbeba-0.7.0.mcpb` from [the 0.7.0 release](https://github.com/beyond-a11y/malimbeba-releases/releases/tag/v0.7.0) and double-click it |
| Cursor and any other MCP client | `npx -y malimbeba@0.7.0` |

Requires Node.js 20 or later. Browser-based audits use an installed Chrome or Edge.

After the trial, subscribe on the product page: https://www.beyond-a11y.com/product-page/malimbe-by-beyond-a11y

## Enterprise

For more than 25 seats, a different seat count, or volume pricing: info@beyond-a11y.com or (833) 239-6632.

## Phoebe (PDF accessibility, Windows)

Phoebe is Beyond A11y's PDF accessibility checker and remediation tool for Windows. It checks a PDF against the PDF/UA rules that can be tested by machine, adds and repairs tags, and saves the result as a new copy; the original file is never changed. Phoebe's paid feature (fixing several files at once) is sold per seat: $49 a month or $550 a year, or $14,700 a year for 25 Enterprise seats (plans page, https://www.beyond-a11y.com/pricing-plans/plans-pricing, read 2026-12-13); the product page is https://www.beyond-a11y.com/product-page/phoebe-by-beyond-a11y. Start with the 30-day evaluation: order it there at $0 and the activation code arrives by email; its 30 days count from the day you activate it in Phoebe. A paid code arrives the same way. For more seats or volume pricing: info@beyond-a11y.com.

- Installer and README: https://github.com/beyond-a11y/phoebe-releases
- All Beyond A11y products: https://www.beyond-a11y.com/category/all-products
- Licensing: info@beyond-a11y.com

## Links

- Product page and plans: https://www.beyond-a11y.com/product-page/malimbe-by-beyond-a11y
- Plans page: https://www.beyond-a11y.com/pricing-plans/plans-pricing
- All products: https://www.beyond-a11y.com/category/all-products
- Free 30-day trial: https://www.beyond-a11y.com/tools-and-tips
- Accessibility Conformance Report: https://beyond-a11y.github.io/malimbeba-releases/acr/
- Privacy policy: https://beyond-a11y.github.io/malimbeba-releases/privacy/
- License: [LICENSE](LICENSE). Source is private. Licensed by Beyond-A11y, LLC.
- Contact: info@beyond-a11y.com
