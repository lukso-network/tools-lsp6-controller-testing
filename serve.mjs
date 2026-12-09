#!/usr/bin/env node
// Zero-dependency static server for the playground.
//
//   node serve.mjs [port]
//
// Serves only this folder (including the bundled vendor/ethers.min.js).
// Listens on 0.0.0.0 (default port 8740) so the
// iOS simulator can open http://127.0.0.1:<port>/.

import { createServer } from "node:http";
import { readFile, stat } from "node:fs/promises";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROOT = path.dirname(fileURLToPath(import.meta.url));
const VENDOR = {
  "/vendor/ethers.min.js": path.join(ROOT, "vendor", "ethers.min.js"),
};
const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript; charset=utf-8",
  ".css": "text/css; charset=utf-8",
  ".md": "text/markdown; charset=utf-8",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
};

const port = Number(process.argv[2] ?? process.env.PORT ?? 8740);
if (!Number.isInteger(port) || port < 1 || port > 65535) {
  console.error(`Invalid port: ${process.argv[2]}`);
  process.exit(2);
}

/** Maps a request path to a file inside ROOT, or null when it must be rejected. */
function resolveRequestPath(rawUrl) {
  // Look at the path exactly as sent (a URL parser would silently resolve
  // "/../x" to "/x"), raw and percent-decoded.
  const rawPath = String(rawUrl).split("?")[0].split("#")[0];
  let pathname;
  try {
    pathname = decodeURIComponent(rawPath);
  } catch {
    return null;
  }
  if (!pathname.startsWith("/") || /[\0\\]/.test(pathname) || /\\/.test(rawPath)) return null;
  // Reject any dot segment or hidden file outright.
  if ([rawPath, pathname].some(p => p.split("/").some(seg => seg === ".." || seg === "." || seg.startsWith(".")))) return null;
  if (VENDOR[pathname]) return VENDOR[pathname];
  if (pathname === "/" || pathname === "") pathname = "/index.html";
  const file = path.resolve(ROOT, "." + path.posix.normalize(pathname));
  if (file !== ROOT && !file.startsWith(ROOT + path.sep)) return null;
  if (!TYPES[path.extname(file)]) return null;
  return file;
}

const server = createServer(async (req, res) => {
  const send = (status, body, type = "text/plain; charset=utf-8") => {
    res.writeHead(status, { "Content-Type": type, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    res.end(body);
  };
  if (req.method !== "GET" && req.method !== "HEAD") return send(405, "Method not allowed");
  const file = resolveRequestPath(req.url ?? "/");
  if (!file) return send(403, "Forbidden");
  try {
    const info = await stat(file);
    if (!info.isFile()) return send(404, "Not found");
    const body = await readFile(file);
    const type = TYPES[path.extname(file)] ?? "application/octet-stream";
    res.writeHead(200, { "Content-Type": type, "Content-Length": body.length, "Cache-Control": "no-store", "X-Content-Type-Options": "nosniff" });
    res.end(req.method === "HEAD" ? undefined : body);
  } catch {
    send(404, "Not found");
  }
  console.log(`${new Date().toISOString()} ${req.method} ${req.url} -> ${res.statusCode}`);
});

server.listen(port, "0.0.0.0", () => {
  console.log(`LSP6 controller tx playground: http://127.0.0.1:${port}/  (serving ${ROOT})`);
});
