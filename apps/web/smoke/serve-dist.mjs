// Serves a built web vault (dist/apps/web/<build>) over HTTPS for the smoke suite.
// ApiService refuses http:// URLs outside a development NODE_ENV, so the vault must be served
// over HTTPS for its API calls to reach the stubs in support/fixtures.ts.
//
// Usage: node serve-dist.mjs <distDir> <port>
import { execFileSync } from "node:child_process";
import { existsSync, mkdirSync, readFileSync, statSync } from "node:fs";
import { createServer } from "node:https";
import { extname, join, normalize, resolve } from "node:path";

const [distArg, portArg] = process.argv.slice(2);
const distDir = resolve(distArg);
const port = Number(portArg);

if (!existsSync(join(distDir, "index.html"))) {
  console.error(`No build at ${distDir}. Build it first, e.g. npx nx build web -c commercial-dev`);
  process.exit(1);
}

// A throwaway self-signed certificate, generated once and gitignored.
const certDir = resolve(import.meta.dirname, ".cert");
const keyFile = join(certDir, "key.pem");
const certFile = join(certDir, "cert.pem");
if (!existsSync(keyFile) || !existsSync(certFile)) {
  mkdirSync(certDir, { recursive: true });
  execFileSync("openssl", [
    "req",
    "-x509",
    "-newkey",
    "rsa:2048",
    "-nodes",
    "-days",
    "365",
    "-subj",
    "/CN=localhost",
    "-keyout",
    keyFile,
    "-out",
    certFile,
  ]);
}

const TYPES = {
  ".html": "text/html; charset=utf-8",
  ".js": "text/javascript",
  ".css": "text/css",
  ".json": "application/json",
  ".svg": "image/svg+xml",
  ".png": "image/png",
  ".ico": "image/x-icon",
  ".woff": "font/woff",
  ".woff2": "font/woff2",
  ".wasm": "application/wasm",
};

createServer({ key: readFileSync(keyFile), cert: readFileSync(certFile) }, (req, res) => {
  const pathname = decodeURIComponent(new URL(req.url, "https://localhost").pathname);
  let file = normalize(join(distDir, pathname));
  if (!file.startsWith(distDir)) {
    res.writeHead(403).end();
    return;
  }
  if (!existsSync(file) || statSync(file).isDirectory()) {
    // Hash routing: every page is index.html. Unknown asset paths 404 so they show up as errors.
    file = pathname === "/" || extname(pathname) === "" ? join(distDir, "index.html") : null;
  }
  if (file == null) {
    res.writeHead(404).end();
    return;
  }
  res.writeHead(200, { "Content-Type": TYPES[extname(file)] ?? "application/octet-stream" });
  res.end(readFileSync(file));
}).listen(port, () => console.log(`Serving ${distDir} at https://localhost:${port}`));
