<img src="ui/assets/malimbe-favicon-256.png" alt="" width="96" height="96">

# Malimbe by Beyond-A11y

**Accessibility, built into the agentic-coding loop.**

Malimbe is among the most comprehensive accessibility toolkits made for AI coding
agents. It brings a highly rigorous, end-user-focused accessibility practice to the
place your team already writes code, measured against **WCAG 2.2 Level A and AA** and,
when you choose it, the European standard **EN 301 549**.

It is rules-based, runs on your own computer, and was built by an accessibility
practitioner with 15 years of experience. Malimbe is used regularly in Claude Code and in
GitHub Copilot in VS Code. Other MCP clients such as Codex, Cursor and Claude Desktop can
launch it too; those have not been tested end to end.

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
`malimbeba-0.12.0-offline.tgz`. It carries every dependency, so npm installs it without
contacting the registry:
```bash
npm install -g --offline ./malimbeba-0.12.0-offline.tgz
```
The plain `malimbeba-0.12.0.tgz` on that page is the npm package; installing it downloads its
dependencies (about 115 packages) from the registry. For Claude Desktop, `malimbeba-0.12.0.mcpb`
on the same page also carries its dependencies; open it with Claude Desktop. With no internet
access Malimbe cannot download a browser for its rendered audits, so point it at an installed
one: `A11Y_BROWSER_CHANNEL=msedge` or `A11Y_BROWSER_PATH` (see CONFIG.md), then run
`malimbeba-doctor` to check. Each release also carries a CycloneDX SBOM
(`malimbeba-0.12.0.cdx.json`) and the third-party notices for every dependency. The releases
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

**The Skills need a validation code.** The Skills are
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
that runs accessibility reviews directly from the page, with no agent in the loop. Malimbe sends no telemetry. With a subscription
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

Most accessibility problems are found after the work is finished, when they cost the
most to fix. Malimbe works at the moment the code is written, and keeps working through
release.

- **Build.** Describe what you need in plain words. Your agent starts from sound
  accessibility practice instead of guesswork.
- **Review.** A highly rigorous review of live sites, internal pages and work that isn't
  published yet, with results ordered by how much they get in a person's way.
- **Govern.** One consistent standard across a team or design system, with evidence
  behind every release decision.
- **Report.** Clear results for developers, managers and procurement, including draft
  conformance reports.

Practitioner Skills add expert judgment to all four. They open with a validation code,
which is free for the trial.

**Check a vendor's VPAT.** Load the report as a PDF, Word or web page file, and see how the
levels it states compare with what Malimbe finds on the product's own pages.

The best way to see how it works is to use it: the trial includes every tool for 30 days.
Once it's installed, the included tutorial walks you through it, and your agent can tell
you which tool to reach for.

---

## Scope and honest limits

- Malimbe assists and gates. It does **not** guarantee conformance or legal compliance.
- Automated checks are necessary, not sufficient. They can miss problems, including a
  control that gives no sign of what it is. Keyboard operation, screen-reader output and
  cognitive clarity still need a person.
- Every audit report ends with what a person still needs to check.
- Priority and confidence ratings help you decide what to fix first. They don't measure
  how real users succeed.

These are stated plainly because a tool that overclaims is worse than no tool.

---

## Requirements

- Node.js **>= 20** (the browser engine, playwright-core, requires it; on older
  Node, npm skips it and browser audits are not available)
- A Chromium-based browser (Chrome or Edge) for browser-backed audits; Malimbe
  can discover or provision one for you.

---

## Status

**v0.12.0.** Built and tested; details may still change ahead of a 1.0 release. See
[RELEASE-NOTES.md](RELEASE-NOTES.md) for what's new.

## Support

Email **info@beyond-a11y.com**, Monday to Friday, 9 to 5 Eastern. We aim to release
fixes within the same week. Fixes ship in the newest version, so update to get them.

**Enterprise plans** get a reply within 3 business days (Monday to Friday). A time for a fix
is not guaranteed.

**Security problems:** email the same address with "Security" in the subject. They go
to the founder and are answered as soon as possible. Please don't report them in
public first.

## License

Proprietary. **Malimbe by Beyond-A11y, LLC.** The 30-day trial is covered by the
`LICENSE` file. Paid plans are covered by the subscription terms shown with the plan
at checkout, with one activation code for each purchased seat. Not for redistribution.

---

_Questions or access requests: info@beyond-a11y.com_
