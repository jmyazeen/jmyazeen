// Local preview of README.md in light and dark at GitHub's README width: node preview.mjs
import { createServer } from "node:http";
import { readFile } from "node:fs/promises";
const page = async () => {
  const md = await readFile(new URL("README.md", import.meta.url), "utf8");
  const only = (m) => md.replace(/<picture><source[^>]*>(<img src=")([^"]*?)-light(\.svg")/g, `<picture>$1$2-${m}$3`).replace(/\n\n/g, "<br>");
  const side = (m, bg, line) => `<section style="background:${bg}"><div style="border:1px solid ${line};border-radius:6px;padding:24px;max-width:894px;margin:auto;box-sizing:border-box">${only(m)}</div></section>`;
  return `<!doctype html><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>README preview</title><style>body{margin:0}section{padding:24px 12px}img{max-width:100%;vertical-align:middle;margin-bottom:8px}</style>${side("dark", "#0d1117", "#30363d")}${side("light", "#fff", "#d0d7de")}`;
};
createServer(async (q, r) => {
  const path = decodeURIComponent(q.url.split("?")[0]);
  try {
    if (path === "/") { const html = await page(); return r.writeHead(200, { "content-type": "text/html" }).end(html); }
    if (!/^\/profile\/cards\/[\w-]+\.svg$/.test(path)) throw 0;
    const svg = await readFile(new URL("." + path, import.meta.url)); // read first: the file is missing for a moment while cards are redrawn
    r.writeHead(200, { "content-type": "image/svg+xml", "cache-control": "no-store" }).end(svg);
  } catch { r.writeHead(404).end(); }
}).listen(4321, "127.0.0.1", () => console.log("http://localhost:4321"));
