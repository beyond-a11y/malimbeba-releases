# Malimbe by Beyond-A11y — configuration

Every environment variable an installed copy of Malimbe reads, what it does and its default.
Nothing here is required to start: every variable has a working default.

## Setting a variable for the MCP server

An MCP client starts Malimbe itself, so set variables in the client's server entry, not only
in your shell. Most clients take an `env` block:

```json
{
  "mcpServers": {
    "malimbe": {
      "command": "node",
      "args": ["/ABS/PATH/dist/index.js"],
      "env": {
        "HTTPS_PROXY": "http://proxy.example.com:8080",
        "NO_PROXY": "intranet.example.com",
        "NODE_EXTRA_CA_CERTS": "C:\\certs\\company-root.pem"
      }
    }
  }
}
```

`malimbeba-doctor` prints the `command` and `args` for your install. Restart the client
after changing a variable. For `malimbeba-ui`, `malimbeba-doctor` and
`malimbeba-license`, set the variable in the shell that runs them.

## Network: company proxy and TLS inspection

| Variable | Purpose | Default |
|---|---|---|
| `HTTPS_PROXY`, `HTTP_PROXY` | Proxy address, such as `http://proxy.example.com:8080`. Upper or lower case (`https_proxy`). With a sign-in: `http://user:password@proxy.example.com:8080`. If only one is set, it is used for both. | No proxy |
| `NO_PROXY` | Comma-separated hosts that skip the proxy. `example.com` also covers its subdomains, for Malimbe's own requests and for the audit browser. `*` means no proxy at all. `localhost`, `127.0.0.1` and `::1` never go through the proxy, whatever this says. | — |
| `NODE_EXTRA_CA_CERTS` | Path to a `.pem` file of extra root certificates, such as the company root certificate of a TLS-inspecting proxy. Read by Node.js when the process starts, so set it before the MCP client launches Malimbe. | — |

What uses these:

- **Malimbe's own requests** (the static page fetch, the redirect safety check before a
  browser audit, and the subscription renewal) use the proxy variables and trust
  `NODE_EXTRA_CA_CERTS`.
- **The audit browser** (Chrome, Edge or Chromium) gets the proxy and `NO_PROXY` from the
  same variables. With no proxy variable set, the browser uses the system proxy settings.
  `NODE_EXTRA_CA_CERTS` is a Node.js setting; the browser does not read it.
- **The Chromium download** (`malimbeba-doctor --fix`) is run by the bundled
  `playwright-core`, which reads the proxy variables itself.

When a request fails, the message names the cause and the variable that fixes it: an
untrusted certificate points to `NODE_EXTRA_CA_CERTS`, a proxy sign-in request (HTTP 407)
to the address format above, a refused or timed-out internal host to `NO_PROXY`. Proxy
passwords are never shown in messages.

## Browser

| Variable | Purpose | Default |
|---|---|---|
| `A11Y_BROWSER_PATH` | Absolute path to a Chrome, Edge or Chromium binary. Checked first. If the file does not exist, Malimbe says so and does not look elsewhere. | — |
| `A11Y_BROWSER_CHANNEL` | Use an installed browser by channel name: `chrome` or `msedge`. Checked second. | — |
| `A11Y_AUTO_INSTALL` | `1` lets an audit install Chromium (with the bundled `playwright-core`) when it finds no browser. Unset or any other value: audits never download anything. `malimbeba-doctor --fix` and `a11y_browser_check` with `install: true` install when asked, whatever this says. | Off |
| `A11Y_BROWSER_NO_SANDBOX` | `1` starts the audit browser without Chrome's security sandbox. Chrome keeps its sandbox otherwise, on every system: audited pages are untrusted. Root accounts and many containers and CI runners cannot start it; there, run Malimbe as an ordinary user, or set this where the container itself is the protection. | Sandbox on |
| `MALIMBEBA_NO_RENEWAL` | `1` never checks a subscription online. Use `malimbeba-license computer <code>` and `offline-code` for a code that needs no connection. | Check on, subscription codes only |

With neither `A11Y_BROWSER_PATH` nor `A11Y_BROWSER_CHANNEL` set, Malimbe looks for Chrome
and Edge in their usual install folders (on Windows it reads `ProgramFiles`,
`ProgramFiles(x86)` and `LOCALAPPDATA` to find them), then for a Chromium that Playwright
installed. If none is found, browser audits say so and static audits still work.
`malimbeba-doctor` starts and closes the browser it finds before it reports Ready.

Read by the bundled `playwright-core`, not by Malimbe: `PLAYWRIGHT_BROWSERS_PATH` (where
Chromium is installed and looked for) and `PLAYWRIGHT_DOWNLOAD_HOST` (a mirror to download
it from instead of `cdn.playwright.dev`).

## Licence, configuration and saved files

| Variable | Purpose | Default |
|---|---|---|
| `MALIMBEBA_LICENSE_KEY` | A validation code. Used before a code saved with `malimbeba-license activate`. | — |
| `MALIMBEBA_CONFIG_DIR` | Malimbe's configuration folder: the activated code (`license-key`), its acceptance record (`license-activation.json`), the trial start (`first-run`), a renewed subscription code (`renewed-license`), and `evidence/` when the project's evidence folder cannot be written. | `~/.malimbeba` (your home folder) |
| `MALIMBEBA_EVIDENCE_DIR` | Where audit evidence records are saved. If it cannot be written, Malimbe tries `<config folder>/evidence`; if that fails too, the audit result is returned in full with "Evidence not saved: <reason>". | `<project>/.malimbeba/evidence` |
| `A11Y_MANIFEST_PATH` | The component manifest (library state; commit it). | `./a11y-manifest.json` |

`<project>` is the folder the MCP client starts Malimbe in, normally the open workspace.

## Browser UI (`malimbeba-ui`)

| Variable | Purpose | Default |
|---|---|---|
| `MALIMBEBA_UI_PORT` | Port for the local UI. It listens on `127.0.0.1` only. If the port is in use, it says so and exits. | `4173` |
| `MALIMBEBA_PROJECT_ROOT` | The project whose `.malimbeba/acr/` drafts and `.malimbeba/vendor-acr/` comparisons Malimbe's pages read and write. | The folder `malimbeba-ui` is started in |

## Tests only (source repository)

| Variable | Purpose |
|---|---|
| `MALIMBEBA_BROWSER_TESTS` | `1` runs the browser test suite (`npm run test:browser`). |
| `MALIMBEBA_LIVE_TESTS` | `1` also runs the few tests that load public websites. |

The build and release scripts in the source repository read further variables of their
own. None of them affects an installed copy.

## Wiring it to a repo

The server resolves the manifest and any served asset files **against the process working directory**, which for an editor-launched MCP is the open workspace. To wire it to a repo:

1. Launch the MCP with the repo as cwd (VS Code / Claude Code / Codex do this automatically when the config lives in the repo).
2. Commit `a11y-manifest.json` at the repo root so `a11y_library_status` and `a11y_consistency_check` read real library state.
3. For pre-production checks, `a11y_audit_demo` serves component files **from paths under that cwd** — so `files: ["dist/my-dialog.js"]` resolves inside the repo, and path-escape outside the workspace is refused.

Suggested repo layout the tool is ready to consume:

```
repo/
  a11y-manifest.json        # library state (committed)
  .vscode/mcp.json          # launches the server with the repo as cwd
  packages/ui/dist/*.js     # built components a11y_audit_demo can mount
```

No repo is bundled with this package; these are the hooks a consuming repo plugs into.

See also [SECURITY.md](SECURITY.md) for every outbound connection and what is stored where.
