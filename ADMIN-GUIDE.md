# Malimbe: IT administrator and security guide

For Malimbe 0.12.0. Checked against the code of 0.11.5 on 31 December 2026; what 0.12.0 changes was checked on 1 January 2027.

Malimbe is a rules-based accessibility testing tool for AI coding agents. It runs on the user's
computer as a local program that the coding agent starts (an MCP server over standard input and output).

## Requirements

- Node.js 20 or later.
- Chrome or Edge already installed, or a Chromium that Malimbe installs with Playwright. Without a browser only the
  static rules run, and the report says so.
- No administrator rights: it is an npm package, run by the user.

## What it connects to

| Connection | When | What is sent | How to stop it |
|---|---|---|---|
| The pages being audited, and whatever those pages load | When the user or their agent asks for an audit | Ordinary browser requests | Don't audit the page |
| `malimbeba-licensing-webhook.vercel.app` | Only with a subscription code: when it is activated on a computer, once its paid period is over, and when someone runs `malimbeba-license renew` or `release` | The activation code and an anonymous fingerprint of the computer | `MALIMBEBA_NO_RENEWAL=1` |
| Playwright's browser download | Only when `malimbeba-doctor --fix` or the install option is used, or `A11Y_AUTO_INSTALL=1` is set | A download request | Install Chrome or Edge, and set `A11Y_AUTO_INSTALL=0` |
| Google or Microsoft services | While an audit's browser is open: Chrome's or Edge's own background requests | Set by the browser, not by Malimbe | The browser's enterprise policies |

Malimbe has no usage tracking and sends no page content or results to Beyond-A11y. The results go to the AI coding agent that
asked for them, and from there to whichever AI provider that agent uses. That is the customer's agreement with that provider.

With the subscription check off, each computer needs a code fetched for it (see "Two computers per code").
Trial codes, evaluation codes and codes without a subscription never connect.

## Company proxy

Set `HTTPS_PROXY` (and `HTTP_PROXY` and `NO_PROXY` if used). Page audits, the subscription check and the audit browser
all use them. Pages on the user's own computer never go through the proxy.

Some coding agents start MCP servers with only a few environment variables. If audits fail behind the proxy, put the
variables in the `env` block of the agent's MCP configuration. Sign-in to the proxy works when the name and password are in
the address. Integrated Windows sign-in (NTLM, Kerberos) has not been tested.

If the proxy inspects encrypted traffic, set `NODE_EXTRA_CA_CERTS` to the company's root certificate file. Chrome and Edge use
the certificates the computer already trusts.

## Browser sandbox

Chrome's security sandbox is on. It cannot start as root, or in many containers; Malimbe then says so and runs no browser
checks. Run it as an ordinary user. Where the container is itself the protection, `A11Y_BROWSER_NO_SANDBOX=1` turns the sandbox
off.

## What it writes

| Where | What |
|---|---|
| `<home>/.malimbeba` (or `MALIMBEBA_CONFIG_DIR`) | First-run date, the activation code and its acceptance date, a renewed code |
| `<project>/.malimbeba/evidence` (or `MALIMBEBA_EVIDENCE_DIR`) | One JSON file per recorded audit: the address, findings, and short pieces of the page's markup. If this folder can't be written, the files go to `evidence` in the configuration folder |
| `<project>/.malimbeba/acr` | Accessibility Conformance Report drafts (JSON, HTML, PDF) |
| `<project>/.malimbeba/vendor-acr` | Comparisons of a vendor's VPAT with Malimbe's findings (JSON, HTML, PDF), with the levels and remarks read from the VPAT. The VPAT file itself is not copied there |
| `<project>/a11y-manifest.json` (or `A11Y_MANIFEST_PATH`) | The component library record |
| Playwright's browser folder (or `PLAYWRIGHT_BROWSERS_PATH`) | Chromium, only if installed through Malimbe |

Evidence can hold text from the audited page. Treat it like the page itself. To remove everything, uninstall the package and
delete these files.

## The local web page (`malimbeba-ui`)

Optional. It listens on `127.0.0.1` only, so other computers cannot reach it. It answers only to this computer's own
names, and takes audits and changes only from its own page. It has no sign-in: any program running on the same computer
can use it.

## What an audit may open

Addresses come from the user or their AI agent. Malimbe refuses cloud metadata addresses, including through redirects and
requests made by the page. It allows internal and local addresses on purpose, because auditing those is the product's job.
A small timing gap remains between the redirect check and the browser's own visit.

## Deploying a licence

Set `MALIMBEBA_LICENSE_KEY`, or run `malimbeba-license activate <code>`. Codes are checked by signature on the computer.

Each paid seat has its own code, created after the order is verified with Wix. During a plan's free 30 days the codes cover only that period and its grace
days; they continue only once the payment is verified. A 25-seat plan comes with 25 codes in one
email; give each person their own. `malimbeba-license status` shows which seat a code is.

Without a valid code or trial, Malimbe still starts, and every tool answers with the licence message and runs nothing.

### Two computers per code

A code is for one person, on up to two computers, such as a laptop and a desktop. A third computer is refused, with a
message that says how to free one.

- **Replacing a computer:** run `malimbeba-license release` on the old computer, then activate the code on the new one.
- **Lost or wiped computer:** write to info@beyond-a11y.com and we free its place within 3 business days.
- **What is sent:** the code and a fingerprint. The fingerprint is a one-way hash of the operating system's own id for the
  computer, mixed with the license id. We cannot turn it back into that id, and it holds no names.
- **No connection:** a new code works for 7 days unconfirmed. To go on without a connection, run `malimbeba-license computer
  <code>` there, then `malimbeba-license offline-code <code> <id>` on any connected computer, and activate what it prints.
  The code lasts for the paid period, so this is repeated each period.
- **Counts as separate computers:** Windows and Linux (WSL) on one PC, each container, and each reinstalled system. Cloned
  disk images that share one system id count as one.

## Components

Each release carries a CycloneDX list of every library it ships (`malimbeba-<version>.cdx.json`, attached to the release with
`THIRD-PARTY-NOTICES`, which also ships in the package). Licences in use in 0.12.0: MIT, ISC, BSD-2-Clause, BSD-3-Clause,
0BSD, Zlib (with MIT), Apache-2.0 (playwright-core) and MPL-2.0 (axe-core). No GPL or AGPL. `npm audit` on
1 January 2027: 0 known vulnerabilities.

## Support and security reports

- Support: info@beyond-a11y.com, Monday to Friday, 9 to 5 Eastern.
- Enterprise plans: a reply within 3 business days (Monday to Friday). A time for a fix is not guaranteed.
- Fixes: we aim to release them within the same week, in the newest version. Older versions are not patched separately.
- Security problems: the same address, with "Security" in the subject. They go to the founder and are answered as soon as
  possible. Please don't report them in public first.

## Terms

The free trial is covered by the `LICENSE` file. Paid plans are covered by the subscription terms shown with each plan at
checkout: a cover page to the Common Paper Software License Agreement 1.1.
