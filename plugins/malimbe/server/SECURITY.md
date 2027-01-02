# Malimbe by Beyond-A11y — security notes

For security reviewers: every outbound connection Malimbe makes, what it stores and where,
the protections on its local servers, and how to report a vulnerability. Environment
variables are in [CONFIG.md](CONFIG.md).

Malimbe sends no telemetry, usage data or crash reports.

## Reporting a vulnerability

Email **info@beyond-a11y.com** with "Security" in the subject, the version
(`malimbeba-license status` or `npm ls -g malimbeba`), what you found and how to reproduce it.
Security reports go to the founder and are answered as soon as possible. Please do not report a
vulnerability in public first. Other support: the same address, Monday to Friday, 9 to 5 Eastern;
fixes aim to ship within the same week, in the newest version. Enterprise plans get a reply within
3 business days (Monday to Friday); a time for a fix is not guaranteed.

## Outbound connections

| What | Host | When | What is sent |
|---|---|---|---|
| Subscription renewal | `malimbeba-licensing-webhook.vercel.app`, HTTPS, port 443 | Only for a subscription code (monthly or annual plan): when it is activated on a computer (one code works on up to two), once its paid period is over (the last 7 days of the code, its grace days), and when you run `malimbeba-license renew` or `release`. Trials and every other kind of code never connect. `MALIMBEBA_NO_RENEWAL=1` turns it off. | A POST to `/api/renew` whose body is the validation code and an anonymous fingerprint of the computer: a SHA-256 hash of the operating system's install id with the license id. The id itself never leaves the computer. |
| Audits you ask for | The URL you give, and whatever that page loads | When a tool or `malimbeba-ui` audits a URL or crawls a site | Ordinary web requests: a static fetch of the page, a check of its redirect chain, and a page load in the audit browser |
| Chromium download | `cdn.playwright.dev`, or `PLAYWRIGHT_DOWNLOAD_HOST` | Only when you run `malimbeba-doctor --fix`, call `a11y_browser_check` with `install: true`, or set `A11Y_AUTO_INSTALL=1` and an audit finds no browser | A download by the bundled `playwright-core` |
| The browser's own requests | Google or Microsoft hosts | While an installed Chrome or Edge is running an audit | Whatever that browser sends on its own (see below) |

Details:

- **Renewal.** The request times out after 6 seconds and refuses redirects. The answer is a
  new code, which Malimbe accepts only if its Ed25519 signature verifies against the public
  key built into the package and it continues the same subscription. It is saved as
  `renewed-license` in the configuration folder; the code you activated is never rewritten.
  A failed or blocked check changes nothing: the current code works until its end date,
  which includes 7 days of grace after the paid period. The MCP server and `malimbeba-ui`
  check when they start: in the background while the current code still covers the computer,
  so a slow or blocked network never delays them, and before starting when it does not.
  `malimbeba-ui` also checks again before refusing an audit, at most every 10 minutes, so a
  renewed plan works without restarting it. As with any HTTPS request, the server also
  sees the address the request comes from.
- **Audits.** Malimbe fetches the page you name, as you would in a browser. Requests to
  cloud instance-metadata addresses (`169.254.0.0/16`, `metadata.google.internal` and
  similar) are refused, including on redirects and in requests the audited page makes.
  Local and intranet addresses are allowed on purpose: auditing them is a feature. The
  static fetch stops reading a page past 10 MB. `a11y_audit_demo` can also load ES module
  URLs that you pass it in `modules`.
- **The browser's own requests.** Malimbe starts Chrome with `--gaia-url` pointed at a
  closed local port, so Chrome does not ask `accounts.google.com` for sign-in state.
  An installed Chrome still makes other background requests. Found 2026-12-15 on a GitHub
  Actions Linux runner: `clients2.google.com`, `www.google.com` and `www.gstatic.com`.
  Malimbe does not block them, because the same hosts serve fonts and scripts to many of
  the pages being audited. Edge makes its own requests to Microsoft in the same way.
  A Playwright-installed Chromium is a separate browser from any installed Chrome.
- **Proxy and certificates.** All of the above go through `HTTPS_PROXY`, `HTTP_PROXY` and
  `NO_PROXY` when set. Malimbe's own requests trust `NODE_EXTRA_CA_CERTS`. Certificate
  checking is never turned off. See CONFIG.md.

To allow Malimbe through a firewall: `malimbeba-licensing-webhook.vercel.app` on port 443
for renewal (subscription codes only), the sites you audit, and `cdn.playwright.dev` if
you install Chromium through Malimbe rather than using an installed Chrome or Edge.

## What is stored, and where

| Where | What |
|---|---|
| Configuration folder: `~/.malimbeba`, or `MALIMBEBA_CONFIG_DIR` | `license-key` (the activated validation code), `license-activation.json` (licence id and acceptance time), `first-run` (trial start time), `renewed-license` (a renewed subscription code), and `evidence/` when the project's evidence folder cannot be written |
| `<project>/.malimbeba/evidence/`, or `MALIMBEBA_EVIDENCE_DIR` | One JSON record per browser audit: the audited URL or file, the report and its findings with short pieces of the page's markup, the policy version and Malimbe's version |
| `<project>/.malimbeba/acr/` | Accessibility Conformance Report drafts and their HTML and PDF output |
| `<project>/.malimbeba/vendor-acr/` | Comparisons of a vendor's VPAT with Malimbe's findings (JSON, HTML, PDF): the file's name, the levels and remarks read from it, and the findings on the pages you gave. The VPAT file itself is not copied there |
| `<project>/a11y-manifest.json`, or `A11Y_MANIFEST_PATH` | Component manifest, written only by `a11y_manifest_record` |
| Playwright's browser folder, or `PLAYWRIGHT_BROWSERS_PATH` | Chromium, only if installed through Malimbe |

`<project>` is the folder Malimbe is started in. Treat the validation code as you would a
licence key, and never commit it to a repository. Evidence records, ACR drafts and VPAT comparisons hold the URLs and findings of the pages you audited, and
evidence holds short pieces of their markup, which can include text from the page. Treat them
like the pages themselves; keep them out of public repositories if those pages are private.

**The evidence hash is an integrity check, not a signature.** Each evidence record's audit
ID is a SHA-256 of its contents, and `a11y_release_gate` recomputes it before using the
record. That detects a record that changed after it was written. It does not prove who ran
the audit or where: anyone who edits a record can compute a new hash, and the audit ID
then changes with it.

## Local servers

**`malimbeba-ui`** listens on `127.0.0.1` only (port 4173, or `MALIMBEBA_UI_PORT`). It has
no sign-in, so any program or user on the same computer can reach it. Against web pages
in your browser:

- It sends no `Access-Control-Allow-Origin` header and answers no CORS preflight, so other
  sites cannot read its answers.
- A request whose `Host` is not `127.0.0.1:<port>` or `localhost:<port>` gets 403, which
  stops DNS-rebinding pages.
- Every POST must be `application/json`, and when the browser sends an `Origin`, it must be
  the UI's own; otherwise 403. Request bodies are limited to 1 MB, or 28 MB where you load a
  VPAT file (the file itself: 20 MB, or 5 MB for a web page file).
- With no valid licence or trial, the audit, ACR and VPAT routes answer 403 with the licence
  message and run nothing.

**`a11y_audit_demo`** serves the component files you pass it from a temporary server on
`127.0.0.1` at a random port, for the length of the audit. It refuses files outside the
working directory.

**The MCP server** talks to its client over stdio only and opens no port.

## Licensing

Validation codes are checked offline against an Ed25519 public key built into the package.
The check is a licence gate, not copy protection. Without a valid code or trial, the MCP
server still starts, and every tool answers with the licence message.
