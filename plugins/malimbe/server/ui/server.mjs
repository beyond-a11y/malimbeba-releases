#!/usr/bin/env node
import { createServer } from "node:http";
import { createReadStream, existsSync, statSync } from "node:fs";
import { readFile } from "node:fs/promises";
import { extname, join, normalize, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { classifyTarget, runAxeAudit } from "../dist/engine/axe.js";
import { createAuditEvidence, saveAuditEvidence } from "../dist/engine/evidence.js";
import { getEntitlement, licenceRequiredMessage } from "../dist/trial.js";
import { checkEntitlement } from "../dist/renewal.js";
import { buildReport, reportToMarkdown } from "../dist/engine/report.js";
import { runCrawlAudit } from "../dist/tools/crawlAudit.js";
import { applyStandardsToRun } from "../dist/rules/en301549.js";
import { parseStandards } from "../dist/rules/standards.js";
import { closeBrowser, htmlToPdf } from "../dist/engine/render.js";
import { startSignIn, endSignIn, extendSignIn, signInStatus, runSignedIn, maskForSignedIn, SignInError } from "../dist/engine/signin.js";
import { ACR_LEVELS } from "../dist/engine/acr.js";
import { acrToHtml } from "../dist/engine/acrHtml.js";
import { writeAcr } from "../dist/engine/acrOutput.js";
import { decideDraft, listAcrDrafts, loadAcrDraft, withAcrDetails, withAcrOverride } from "../dist/engine/acrStore.js";
import { runVendorAcrCheck } from "../dist/engine/vendorAcrRun.js";
import {
  listVendorAcrReports,
  loadVendorAcrReport,
  vendorAcrDirectory,
  vendorAcrSummary,
  vendorAcrToHtml,
  writeVendorAcrPdf,
} from "../dist/engine/vendorAcrReport.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)));
const carouselSource = resolve(root, "..", "components", "carousel.js");
const tutorialMarkdown = resolve(root, "..", "TUTORIAL.md");
const docs = new Map([
  ["/docs/README.md", resolve(root, "..", "README.md")],
  ["/docs/CONFIG.md", resolve(root, "..", "CONFIG.md")],
  ["/docs/components/README.md", resolve(root, "..", "components", "README.md")],
]);
const port = Number(process.env.MALIMBEBA_UI_PORT || 4173);
const maxBodyBytes = 1024 * 1024;
/** A chosen VPAT file travels as base64 in the request: 20 MB of file is under 27 MB of text, plus the form's other fields. */
const maxVendorBodyBytes = 28 * 1024 * 1024;

function dirname(path) {
  return path.replace(/[\\/][^\\/]*$/, "");
}

/** JSON with no Access-Control-Allow-Origin: other sites cannot read anything this server answers. */
function sendJson(res, status, payload) {
  res.writeHead(status, { "Content-Type": "application/json; charset=utf-8", "Cache-Control": "no-store" });
  res.end(JSON.stringify(payload));
}

/**
 * The server answers only to its own address. A page on another site that rebinds its DNS name to
 * 127.0.0.1 still sends its own name as Host, so it is refused (DNS rebinding).
 */
function isOwnHost(req) {
  const host = String(req.headers.host || "").toLowerCase();
  const port = server.address()?.port;
  return host === `127.0.0.1:${port}` || host === `localhost:${port}`;
}

/**
 * The same licence gate as the MCP server (enterprise plan decisions 3 and E19): with no valid
 * licence or trial, the audit and ACR routes answer with the licence message instead of running.
 */
// The online check is retried at most this often while refusing, so a paid plan whose stored code
// has ended is renewed without restarting the UI, and an offline computer is not slowed on every click.
const RECHECK_MS = 10 * 60 * 1000;
let lastCheck = 0;

async function licenceRefusal() {
  let entitlement = getEntitlement();
  if (!entitlement.allowed && Date.now() - lastCheck > RECHECK_MS) {
    lastCheck = Date.now();
    entitlement = await checkEntitlement();
  }
  return entitlement.allowed ? undefined : { error: licenceRequiredMessage(entitlement, "ui"), licence: true };
}

function contentType(path) {
  return {
    ".html": "text/html; charset=utf-8",
    ".js": "text/javascript; charset=utf-8",
    ".css": "text/css; charset=utf-8",
    ".txt": "text/plain; charset=utf-8",
  }[extname(path)] || "application/octet-stream";
}

async function readJson(req, limit = maxBodyBytes, tooLarge = "Request body is too large.") {
  const chunks = [];
  let size = 0;
  for await (const chunk of req) {
    size += chunk.length;
    if (size > limit) throw new Error(tooLarge);
    chunks.push(chunk);
  }
  try {
    return JSON.parse(Buffer.concat(chunks).toString("utf8"));
  } catch (error) {
    // The parser's own message quotes part of the body; the caller gets plain words.
    throw new Error("The request is not valid JSON.", { cause: error });
  }
}

/** Audit as the page asked: signed in (in the sign-in window, masked unless keep_page_text) or not. */
async function audit(input) {
  if (input.signed_in !== true) return auditOnce(input);
  return runSignedIn({ keepPageText: input.keep_page_text === true }, async () => maskForSignedIn(await auditOnce(input)));
}

async function auditOnce(input) {
  const url = String(input.url || "").trim();
  if (!url) throw new Error("Enter a URL first.");
  const urls = Array.isArray(input.urls) ? input.urls.map((u) => String(u).trim()).filter(Boolean).slice(0, 19) : [];
  // Signed in, links are never followed: the named pages make a crawl.
  const crawl = Boolean(input.crawl) || urls.length > 0;
  const maxPages = Math.max(1, Math.min(20, Number(input.max_pages) || 20));
  // WCAG, EN 301 549 or both, as the page's checkboxes say; refused when neither.
  const standards = parseStandards({ wcag: input.wcag, en_301_549: input.en_301_549 });

  if (crawl) {
    const run = await runCrawlAudit(url, urls.length ? urls.length + 1 : maxPages, "browser", undefined, standards, urls);
    return { kind: "crawl", report: run.payload, markdown: run.markdown };
  }

  const scope = classifyTarget(url);
  const raw = await runAxeAudit(url, { scope, pageContext: true });
  if (raw.error) throw new Error(raw.error);
  const run = applyStandardsToRun(raw, standards);
  // Signed in, the evidence file is masked too: it stays on disk after the sign-in ends.
  const report = maskForSignedIn(buildReport(run));
  const evidence = createAuditEvidence(report, maskForSignedIn(run), { kind: "deployed", ref: maskForSignedIn(url) });
  const saved = saveAuditEvidence(evidence);
  return {
    kind: "page",
    report: { ...report, evidence: saved.evidence },
    markdown: `${reportToMarkdown(report)}\n\n${saved.markdown}`,
  };
}

/** ACR drafts live under <project>/.malimbeba/acr; the project is where the MCP server ran. */
const acrRoot = resolve(process.env.MALIMBEBA_PROJECT_ROOT || process.cwd());
const ACR_DETAIL_FIELDS = ["title", "productName", "productDescription", "contact", "reportDate", "manualScreenReader", "manualOther"];

function acrView(draft) {
  const decision = decideDraft(draft);
  const { pages, overrides, ...details } = draft;
  return { details, pages: pages.map((p) => ({ name: p.name, url: p.url })), levels: ACR_LEVELS, ...decision };
}

function sendText(res, status, type, body, extra = {}) {
  res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", ...extra });
  res.end(body);
}

/**
 * A write or an audit must come from this server's own page: JSON (a cross-site form or no-cors
 * fetch cannot send that content type without a preflight, which this server never grants) and, when the browser sends an Origin, this server's origin.
 */
function sameOriginJson(req) {
  if (!String(req.headers["content-type"] || "").toLowerCase().startsWith("application/json")) return false;
  const origin = req.headers.origin;
  return !origin || origin === `http://${req.headers.host}`;
}

/**
 * The VPAT a vendor check reads: the file chosen in the page, sent as its name and base64 bytes,
 * or a path on this computer. The bytes are only ever read as a report; the name is kept for the
 * report's "VPAT file" line and to tell the format.
 */
function vendorSource(body, text) {
  const file = body.source_file;
  if (file && typeof file === "object") {
    const name = text(file.name, 300);
    const data = typeof file.data === "string" ? file.data : "";
    if (!name || !data) throw new Error("Choose the VPAT file.");
    if (data.length % 4 !== 0 || !/^[A-Za-z0-9+/]*={0,2}$/.test(data)) throw new Error("The VPAT file could not be read as a file. Choose it again.");
    return { sourceData: Buffer.from(data, "base64"), sourceName: name };
  }
  const sourcePath = text(body.source_path, 4000);
  if (!sourcePath) throw new Error("Choose the VPAT file.");
  return { sourcePath };
}

/** Vendor VPAT reports live under <project>/.malimbeba/vendor-acr. */
async function vendorAcrApi(req, res, path) {
  if (path === "/api/vendor-acr" && req.method === "GET") {
    return sendJson(res, 200, { root: vendorAcrDirectory(acrRoot), drafts: listVendorAcrReports(acrRoot) }), true;
  }
  const m = path.match(/^\/api\/vendor-acr\/([a-z0-9][a-z0-9-]{0,79})(\/report\.html|\/report\.pdf)?$/);
  if (m) {
    const [, id, action] = m;
    const report = loadVendorAcrReport(id, acrRoot);
    if (!action && req.method === "GET") return sendJson(res, 200, report), true;
    if (action === "/report.html" && req.method === "GET") {
      return sendText(res, 200, "text/html; charset=utf-8", vendorAcrToHtml(report)), true;
    }
    if (action === "/report.pdf" && req.method === "GET") {
      const file = await writeVendorAcrPdf(report, acrRoot);
      if (!file) throw new Error("No browser available to print the PDF.");
      sendText(res, 200, "application/pdf", await readFile(file), { "Content-Disposition": `attachment; filename="${id}.pdf"` });
      return true;
    }
  }
  if (path === "/api/vendor-acr" && req.method === "POST") {
    const body = await readJson(req, maxVendorBodyBytes, "The VPAT file is larger than 20 MB.");
    const text = (value, max) => String(value || "").trim().slice(0, max) || undefined;
    const source = vendorSource(body, text);
    const productName = text(body.product_name, 300);
    if (!productName) throw new Error("Enter the product name.");
    // Refused, not cut short: a dropped page would go unaudited and a dropped name unredacted.
    if (body.pages?.length > 20) throw new Error("Give at most 20 product pages.");
    if (body.redact?.length > 20) throw new Error("Give at most 20 names to redact.");
    const pages = (Array.isArray(body.pages) ? body.pages : [])
      .map((p) => ({ name: text(p?.name, 60), url: text(p?.url, 4000), key: text(p?.key, 200) }));
    if (!pages.length || pages.some((p) => !p.name)) throw new Error("Give at least one product page, each with a name.");
    const { id, report } = await runVendorAcrCheck({
      title: text(body.title, 200),
      productName,
      vendorProductVersion: text(body.vendor_product_version, 300),
      vendorReportDate: text(body.vendor_report_date, 60),
      ...source,
      format: ["html", "docx", "pdf"].includes(body.format) ? body.format : undefined,
      enEdition: ["4.1.1", "3.2.1"].includes(body.en_301_549) ? body.en_301_549 : undefined,
      redact: Array.isArray(body.redact) ? body.redact.map((term) => String(term).slice(0, 200)) : undefined,
      pages,
      resultsDir: text(body.results_dir, 4000),
    }, { root: acrRoot });
    const links = { html: `/api/vendor-acr/${id}/report.html`, pdf: `/api/vendor-acr/${id}/report.pdf` };
    return sendJson(res, 200, { id, ...links, problems: report.problems, summary: vendorAcrSummary(report) }), true;
  }
  return false;
}


/** /api/acr routes. Returns true when it handled the request. */
async function acrApi(req, res, path) {
  if (path === "/api/acr" && req.method === "GET") return sendJson(res, 200, { root: acrRoot, drafts: listAcrDrafts(acrRoot) }), true;
  const m = path.match(/^\/api\/acr\/([a-z0-9][a-z0-9-]{0,79})(\/level|\/details|\/report\.html|\/report\.pdf)?$/);
  if (!m) return false;
  const [, id, action] = m;
  const draft = loadAcrDraft(id, acrRoot);
  if (!action && req.method === "GET") return sendJson(res, 200, acrView(draft)), true;
  if (action === "/report.html" && req.method === "GET") {
    return sendText(res, 200, "text/html; charset=utf-8", acrToHtml(draft, decideDraft(draft))), true;
  }
  if (action === "/report.pdf" && req.method === "GET") {
    const file = join(acrRoot, ".malimbeba", "acr", `${id}.pdf`);
    if (!(await htmlToPdf(acrToHtml(draft, decideDraft(draft)), file))) throw new Error("No browser available to print the PDF.");
    sendText(res, 200, "application/pdf", await readFile(file), { "Content-Disposition": `attachment; filename="${id}.pdf"` });
    return true;
  }
  if (action === "/level" && req.method === "POST") {
    const body = await readJson(req);
    const criterion = String(body.criterion || "");
    const level = String(body.level || "");
    const next = level === "automatic"
      ? withAcrOverride(draft, criterion, null)
      : withAcrOverride(draft, criterion, { level, reason: String(body.reason || ""), ...(body.reviewer ? { reviewer: String(body.reviewer).slice(0, 120) } : {}) });
    await writeAcr(next, { root: acrRoot });
    return sendJson(res, 200, acrView(next)), true;
  }
  if (action === "/details" && req.method === "POST") {
    const body = await readJson(req);
    const changes = Object.fromEntries(ACR_DETAIL_FIELDS.filter((k) => typeof body[k] === "string").map((k) => [k, body[k].slice(0, 2000)]));
    const next = withAcrDetails(draft, changes);
    await writeAcr(next, { root: acrRoot });
    return sendJson(res, 200, acrView(next)), true;
  }
  return sendJson(res, 405, { error: "Method not allowed." }), true;
}

const server = createServer(async (req, res) => {
  try {
    if (!isOwnHost(req)) return sendJson(res, 403, { error: `Open Malimbe at http://127.0.0.1:${server.address()?.port}/.` });
    const requestUrl = new URL(req.url || "/", `http://${req.headers.host}`);
    if (requestUrl.pathname === "/health") return sendJson(res, 200, { ok: true, service: "malimbeba-ui" });
    if (req.method === "POST" && !sameOriginJson(req)) {
      return sendJson(res, 403, { error: "Changes are accepted only as JSON from this Malimbe page." });
    }
    const isApi = requestUrl.pathname === "/api/audit" || requestUrl.pathname === "/api/signin" || requestUrl.pathname.startsWith("/api/acr") || requestUrl.pathname.startsWith("/api/vendor-acr");
    if (isApi) {
      const refusal = await licenceRefusal();
      if (refusal) return sendJson(res, 403, refusal);
    }
    if (requestUrl.pathname === "/api/audit" && req.method === "POST") {
      if (!sameOriginJson(req)) return sendJson(res, 403, { error: "Audits are accepted only from this Malimbe page." });
      const body = await readJson(req);
      try {
        parseStandards({ wcag: body.wcag, en_301_549: body.en_301_549 });
      } catch (error) {
        return sendJson(res, 400, { error: error.message });
      }
      try {
        return sendJson(res, 200, await audit(body));
      } catch (error) {
        if (error instanceof SignInError) return sendJson(res, 409, { error: error.message });
        throw error;
      }
    }
    if (requestUrl.pathname === "/api/signin") {
      if (req.method === "GET") return sendJson(res, 200, signInStatus());
      if (req.method !== "POST") return sendJson(res, 405, { error: "Method not allowed." });
      const body = await readJson(req);
      try {
        if (body.action === "start") {
          const started = await startSignIn(String(body.url || "").trim());
          return sendJson(res, 200, { ...signInStatus(), ...(started.replaced ? { replaced: started.replaced } : {}), ...(started.note ? { note: started.note } : {}) });
        }
        if (body.action === "end") return sendJson(res, 200, { ...signInStatus(), ended: await endSignIn() });
        if (body.action === "extend") return sendJson(res, 200, { extended: extendSignIn(), ...signInStatus() });
        return sendJson(res, 400, { error: "action must be start, extend or end." });
      } catch (error) {
        if (error instanceof SignInError) return sendJson(res, 400, { error: error.message });
        throw error;
      }
    }
    if (requestUrl.pathname.startsWith("/api/acr")) {
      try {
        if (await acrApi(req, res, requestUrl.pathname)) return;
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : "The ACR request failed." });
      }
    }
    if (requestUrl.pathname.startsWith("/api/vendor-acr")) {
      try {
        if (await vendorAcrApi(req, res, requestUrl.pathname)) return;
      } catch (error) {
        return sendJson(res, 400, { error: error instanceof Error ? error.message : "The vendor VPAT request failed." });
      }
    }
    if (req.method !== "GET" && req.method !== "HEAD") return sendJson(res, 405, { error: "Method not allowed." });
    if (requestUrl.pathname === "/components/carousel.js") {
      if (!existsSync(carouselSource) || !statSync(carouselSource).isFile()) return sendJson(res, 404, { error: "Not found." });
      res.writeHead(200, { "Content-Type": "text/javascript; charset=utf-8", "Cache-Control": "no-store" });
      if (req.method === "HEAD") return res.end();
      const stream = createReadStream(carouselSource);
      stream.on("error", (error) => {
        if (!res.headersSent) sendJson(res, 500, { error: error.message });
        else res.destroy(error);
      });
      return stream.pipe(res);
    }
    if (requestUrl.pathname === "/tutorial.md") {
      if (!existsSync(tutorialMarkdown) || !statSync(tutorialMarkdown).isFile()) return sendJson(res, 404, { error: "Not found." });
      res.writeHead(200, { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store" });
      if (req.method === "HEAD") return res.end();
      const stream = createReadStream(tutorialMarkdown);
      stream.on("error", (error) => {
        if (!res.headersSent) sendJson(res, 500, { error: error.message });
        else res.destroy(error);
      });
      return stream.pipe(res);
    }
    const documentPath = docs.get(requestUrl.pathname);
    if (documentPath) {
      if (!existsSync(documentPath) || !statSync(documentPath).isFile()) return sendJson(res, 404, { error: "Not found." });
      res.writeHead(200, { "Content-Type": "text/markdown; charset=utf-8", "Cache-Control": "no-store" });
      if (req.method === "HEAD") return res.end();
      const stream = createReadStream(documentPath);
      stream.on("error", (error) => {
        if (!res.headersSent) sendJson(res, 500, { error: error.message });
        else res.destroy(error);
      });
      return stream.pipe(res);
    }

    const requested = requestUrl.pathname === "/" ? "/index.html" : requestUrl.pathname;
    const file = normalize(join(root, requested));
    const rootPrefix = root.endsWith("\\") || root.endsWith("/") ? root : `${root}${process.platform === "win32" ? "\\" : "/"}`;
    if (!(file === root || file.startsWith(rootPrefix)) || !existsSync(file) || !statSync(file).isFile()) return sendJson(res, 404, { error: "Not found." });
    res.writeHead(200, { "Content-Type": contentType(file), "Cache-Control": "no-store" });
    if (req.method === "HEAD") return res.end();
    const stream = createReadStream(file);
    stream.on("error", (error) => {
      if (!res.headersSent) sendJson(res, 500, { error: error.message });
      else res.destroy(error);
    });
    return stream.pipe(res);
  } catch (error) {
    return sendJson(res, 400, { error: error instanceof Error ? error.message : "The audit bridge failed." });
  }
});

const shutdown = async () => {
  await Promise.allSettled([closeBrowser(), endSignIn()]);
  server.close(() => process.exit(0));
};
process.on("SIGINT", shutdown);
process.on("SIGTERM", shutdown);
server.on("error", (error) => {
  if (error && error.code === "EADDRINUSE") {
    console.error(`Port ${port} is in use. Close the other program or set MALIMBEBA_UI_PORT to a free port.`);
  } else {
    console.error(`Malimbe UI could not start: ${error && error.message ? error.message : error}`);
  }
  process.exit(1);
});
server.listen(port, "127.0.0.1", () => {
  console.error(`Malimbe UI running at http://127.0.0.1:${port}/`);
  // The same start-up check as the MCP server: renews a subscription code that is due.
  lastCheck = Date.now();
  void checkEntitlement().catch(() => undefined);
});