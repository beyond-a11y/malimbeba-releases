<img src="ui/assets/malimbe-favicon-256.png" alt="" width="96" height="96">

# Malimbe by Beyond-A11y

**Accessibility, built into the agentic-coding loop.**

Malimbe is an accessibility engine for developers who build with AI coding
agents. It lets you generate accessible components, stand up and audit a design
system, and review your own or external sites against **WCAG 2.2 Level A and
AA** — without leaving the tools you already code in.

It ships as a Model Context Protocol (MCP) server, a set of encoded-expertise
Skills that the server serves (`a11y://skills`), and plain-language
prompt-building UIs. The MCP server is the plumbing,
the Skills are the practitioner judgment, and the UIs are the front door.
Malimbe is used regularly in Claude Code and in GitHub Copilot in VS Code. It is a
standard stdio MCP server, so other MCP clients such as Codex, Cursor and Claude
Desktop can launch it too; those have not been tested end to end.

Malimbe is a product of **Beyond-A11y, LLC** — [beyond-a11y.com](https://beyond-a11y.com).

## Getting started

Install from npm, then check your license status:
```bash
npm install -g malimbeba
malimbeba-license status
```
Get the free 30-day trial code (a $0 order) or a paid plan on the
[Malimbe product page](https://www.beyond-a11y.com/product-page/malimbe-by-beyond-a11y).

The 30-day trial starts on first launch, not on download.

**Windows PowerShell:** if `npm` or `malimbeba-license` says running scripts is disabled on
this system, PowerShell's execution policy is blocking npm's `.ps1` wrappers. Run the
commands from Command Prompt (`cmd`), or allow local scripts for your account once:
`Set-ExecutionPolicy -Scope CurrentUser RemoteSigned`.

**macOS or Linux, `EACCES` on `npm install -g`:** don't use `sudo`. Give npm a global
folder you own, then install again:
```bash
npm config set prefix ~/.npm-global
export PATH="$HOME/.npm-global/bin:$PATH"   # add this line to your shell profile too
```

**Upgrade or roll back** with npm: `npm install -g malimbeba@latest` to upgrade,
`npm install -g malimbeba@<version>` (for example the version you had before) to go back.
Your validation code and trial stay in `~/.malimbeba`, which an upgrade does not touch.
Without registry access, install the offline tarball of the version you want (below).

**Offline or no npm registry access?** From the public
[Malimbe releases](https://github.com/beyond-a11y/malimbeba-releases/releases) page, download
`malimbeba-0.11.1-offline.tgz`. It carries every dependency, so npm installs it without
contacting the registry:
```bash
npm install -g --offline ./malimbeba-0.11.1-offline.tgz
```
The plain `malimbeba-0.11.1.tgz` on that page is the npm package; installing it downloads its
dependencies (about 100 packages) from the registry. For Claude Desktop, `malimbeba-0.11.1.mcpb`
on the same page also carries its dependencies; open it with Claude Desktop. With no internet
access Malimbe cannot download a browser for its rendered audits, so point it at an installed
one: `A11Y_BROWSER_CHANNEL=msedge` or `A11Y_BROWSER_PATH` (see CONFIG.md), then run
`malimbeba-doctor` to check. Each release also carries a CycloneDX SBOM
(`malimbeba-0.11.1.cdx.json`) and the third-party notices for every dependency. The releases
repository also holds the Claude Code plugin. The source repository is private.

After purchase, activate the validation code sent to you:
```bash
malimbeba-license activate YOUR-VALIDATION-CODE
```
Then run `malimbeba doctor` for browser readiness and your ready-to-paste MCP
configuration. `malimbeba-license status` shows the days left when a code has an end
date.

**Subscriptions renew by themselves.** A code for a monthly or annual plan stays
active while the plan is paid. Once the paid period is over, Malimbe sends the code and
the computer's anonymous fingerprint to Beyond-A11y to confirm the renewal. The check goes to
`malimbeba-licensing-webhook.vercel.app` over HTTPS (port 443) and uses `HTTPS_PROXY`
when set; it is the only host renewal needs. If your network blocks it, the code still works
for 7 days after the paid period. Write to info@beyond-a11y.com for the next code by
email and run `malimbeba-license activate <code>`. `malimbeba-license renew` checks on
demand.

**One code works on up to two computers**, for one person. When you activate a subscription code, Malimbe
checks with Beyond-A11y that no more than two computers use it. It sends the code and an
anonymous fingerprint of the computer. To replace a computer, run
`malimbeba-license release` on the old one first. If a computer can't connect, the code
works for 7 days; `malimbeba-license computer <code>` then shows how to get one that
needs no connection. Trial codes are not tied to a computer and are never sent.

**The Skills need a validation code.** The Skills (see What's included) are
encrypted inside the package and open only with a validation code issued on or
after 2026-12-12. The free 30-day trial code comes from the $0 order on the
[Malimbe product page](https://www.beyond-a11y.com/product-page/malimbe-by-beyond-a11y);
a paid code arrives with your purchase. Without a code the server still runs
and lists the Skills by name, with a note on how to get one. A code issued
before that date still validates the product but cannot open the Skills:
write to info@beyond-a11y.com for a reissued code at no charge.
`malimbeba-license status` reports whether your code opens them.

### No coding agent? Use the browser-only UI

Malimbe's audits and prompt-building don't require an AI coding agent or MCP
client at all. Run:
```bash
malimbeba-ui
```
and open **http://127.0.0.1:4173** in any browser. It's a local-only server
that runs WCAG 2.2 A+AA audits (axe-core, in a headless browser) directly from
the page, with no agent in the loop. Malimbe sends no telemetry. With a subscription
code it checks the code online at activation and each renewal. The browser it
starts loads the pages you audit, and an installed Chrome or Edge can make its own
background requests to its maker. Tested on Windows and Linux; not tested on
macOS. Stop it with Ctrl+C.

### Company networks and security review

Behind a proxy or TLS inspection, set `HTTPS_PROXY`, `HTTP_PROXY`, `NO_PROXY` and
`NODE_EXTRA_CA_CERTS`. [CONFIG.md](CONFIG.md) lists every environment variable;
[SECURITY.md](SECURITY.md) lists every outbound connection, what Malimbe stores and where,
and how to report a vulnerability.

---

## Why Malimbe

Most accessibility tooling sits at the two ends of the workflow: scanners
(axe, Lighthouse, WAVE, Pa11y) that check finished pages, and overlay vendors
that bolt a widget onto a live site. Malimbe works in the middle — at the
moment components are *generated* — and enforces accessibility as a release
requirement rather than a suggestion.

Its guiding principle is honesty about what automation can and cannot prove:

> **Static analysis is necessary, but not sufficient.**

A rules pass can flag a missing label, but it cannot confirm that a keyboard
user can operate a menu, that a screen reader announces state changes, or that
a flow is cognitively clear. Malimbe says so out loud. It assists and it
gates — it never pretends to *guarantee* conformance. That framing keeps the
tool credible and keeps its users out of legal trouble.

---

## What it does

**Build** — Describe a component in plain language and Malimbe maps everyday
phrasing to the right ARIA Authoring Practices pattern (a "searchable dropdown"
becomes a combobox, a "kebab menu" becomes a menu button), says which pattern it
assumed when you ask for guidance, and puts the full keyboard and focus contract
into the prompt your agent receives.

**Review** — Audit a public URL, an internal or localhost URL, or component
files from your repo.
Malimbe runs an axe-core audit of record (WCAG 2.2 A + AA) in a real browser,
plus static rules for cases a scanner can catch on its own. It can crawl a site
same-origin (up to 20 pages), and review *unhosted* component code before it is
ever deployed. Reports can also map findings to EN 301 549 (V4.1.1, or V3.2.1),
alone or together with WCAG; the clauses Malimbe has no check for are listed
for a person (see AUDIT-COVERAGE.md).

**Govern** — Enforce a definition of done across a whole design system: seven
required quality gates, three component risk tiers, a manifest of what has
actually passed, cross-component consistency checks, and a release gate that
**hard-blocks on any critical defect** and treats provenance as a first-class,
enforced input. A claim that a component passed only satisfies the gate when
it is backed by a verifiable reference — a deployed URL, a package version, or
a commit SHA.

---

The server exposes a suite of accessibility tools (component authoring guidance,
paired build/audit prompt builders that stay in sync with everything below, URL
and crawl audits, an axe audit of record, platform and stack detection that
says where each fix has to happen, pre-production review of unhosted
code, a manifest and library-status rollup, a consistency check, a
provenance-enforcing release gate, and a browser-readiness check) plus four
resources — `a11y://policy`, `a11y://ruleset`, `a11y://references`, and
`a11y://ux-guidance` — so an agent can read the governing policy, rule set,
curated external references, and UX guidance directly. The Skills are served as
resources too (see What's included).

Browser-backed audits use Playwright with a layered fallback: Malimbe will
reuse an installed Chrome or Edge where it can (zero download), discover a
system browser, or provision one on request via `malimbeba doctor --fix`.

---

## What's included

- **MCP server** — Node/TypeScript, launched over stdio (see Getting started, above).
- **Skills** — `accessible-ui-design`, `ux-best-practices`,
  `accessible-component-authoring`,
  `accessibility-auditing`, `audit-reporting`, and
  `accessibility-release-governance`, served by the Malimbe server as MCP
  resources (`a11y://skills` lists them; `a11y://skills/<name>` is one Skill)
  and as prompts. They are not installed as files; their text is encrypted in
  the package and opens only with a validation code issued on or after
  2026-12-12 (the free trial code or a paid one; see Getting started). A
  seventh, `malimbeba-dev`
  (build, test, review-gate, and release workflow), is for work on Malimbe's
  own source and is not served. The Skills encode the decision
  hierarchy, non-negotiables, provenance-first audit discipline, human-readable
  reporting, coherent visual design, and the gate/tier governance model, encoded
  so an agent applies them consistently.
- **[WORKFLOWS.md](WORKFLOWS.md)** — a decision tree (create vs. audit) and a
  table of every MCP tool and Skill, what it does, and when to reach for it.
- **UIs** — a guided plain-language door, an expert view with source-of-truth
  and provenance controls, and a component tester that renders pasted markup in
  an isolated frame and reports findings by severity.
- **Clean release package** — includes the runtime (which serves the Skills), installation and
  usage documentation, UI assets, and demos. Test suites, build configuration,
  templates, marketing pages, and customer-specific audit reports stay out of
  the installable tarball.
- **Reference component** — `<a11y-dialog>`, a dialog built on the native
  `<dialog>` element with an explicit focus trap for slotted content. It ships
  inside the `accessible-component-authoring` Skill (so it opens with a
  validation code), passes its own `a11y_audit_demo` audit, and doubles as a
  worked recipe.
- **Example component** — `<malimbe-carousel>` ships as a file in `components/`.
  Its manual reviews are not done and it has not been through the release gate.

---

## Scope and honest limits

- Malimbe checks conformance signals and enforces process. It does **not**
  replace manual verification: keyboard operation, screen-reader output, and
  cognitive clarity are manual gates by design.
- No automated check here detects *missing* semantics: a bare `<div>` "modal"
  with no dialog role produces zero findings, in static and in browser mode. A
  person has to recognise it. Every report ends with "Needs a human check",
  listing what automation cannot decide.
- The task-confidence score is a triage heuristic to help you prioritize, not a
  measurement of real-user success.

These are stated plainly because a tool that overclaims is worse than no tool.

---

## Requirements

- Node.js **>= 20** (the browser engine, playwright-core, requires it; on older
  Node, npm skips it and browser audits are not available)
- A Chromium-based browser (Chrome or Edge) for browser-backed audits; Malimbe
  can discover or provision one for you.

---

## Status

**v0.11.1.** The engine, gates, Skills, UIs, and reference
component are built and tested; the API may still evolve ahead of a 1.0 release.

## Support

Email **info@beyond-a11y.com**, Monday to Friday, 9 to 5 Eastern. We aim to release
fixes within the same week. Fixes ship in the newest version, so update to get them.

**Security problems:** email the same address with "Security" in the subject. They go
to the founder and are answered as soon as possible. Please don't report them in
public first.

## License

Proprietary. **Malimbe by Beyond-A11y, LLC.** The 30-day trial is covered by the
`LICENSE` file. Paid plans are covered by the subscription terms shown with the plan
at checkout, with one activation code for each purchased seat. Not for redistribution.

---

_Questions or access requests: info@beyond-a11y.com_
