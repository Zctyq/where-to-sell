import { build } from "esbuild";
import { readdir, readFile } from "node:fs/promises";
import { basename, extname, resolve, sep } from "node:path";

const brand = JSON.parse(await readFile(new URL("../lib/brand.json", import.meta.url), "utf8"));

const client = await build({
  entryPoints: ["deploy/client.tsx"],
  outdir: ".site-client",
  entryNames: "workbench-[hash]",
  bundle: true,
  minify: true,
  write: false,
  target: "es2022",
  define: { "process.env.NODE_ENV": '"production"' },
  legalComments: "inline",
});

const mime = {
  ".css": "text/css; charset=utf-8",
  ".html": "text/html; charset=utf-8",
  ".ico": "image/x-icon",
  ".js": "text/javascript; charset=utf-8",
  ".png": "image/png",
  ".svg": "image/svg+xml",
  ".webp": "image/webp",
};

const assets = Object.fromEntries(client.outputFiles.map((file) => [
  `/${basename(file.path)}`, { mime: mime[extname(file.path)], base64: Buffer.from(file.contents).toString("base64") },
]));
const workbenchPaths = Object.fromEntries(client.outputFiles.map(({ path }) => [extname(path), `/${basename(path)}`]));
const assetAliases = { "/workbench.css": workbenchPaths[".css"], "/workbench.js": workbenchPaths[".js"] };
for (const file of await readdir("public", { recursive: true })) {
  if (!mime[extname(file)]) continue;
  assets[`/${file.split(sep).join("/")}`] = { mime: mime[extname(file)], base64: (await readFile(resolve("public", file))).toString("base64") };
}

const html = `<!doctype html>
<html lang="zh-CN"><head><meta charset="utf-8"><meta name="viewport" content="width=device-width, initial-scale=1">
<title>${brand.name}｜出海试卖工作台</title>
<meta name="description" content="梳理商品资料，比较海外需求、竞品到手价与每单利润，决定先去哪里试卖。">
<link rel="icon" href="${brand.favicon}">
<link rel="apple-touch-icon" href="${brand.touchIcon}">
<link rel="stylesheet" href="${workbenchPaths[".css"]}"></head>
<body><div id="root"></div><script src="${workbenchPaths[".js"]}" type="module"></script></body></html>`;

assets["/"] = { mime: "text/html; charset=utf-8", base64: Buffer.from(html).toString("base64") };

await build({
  entryPoints: ["deploy/worker.ts"],
  outfile: "dist/server/index.js",
  bundle: true,
  minify: true,
  format: "esm",
  target: "es2022",
  define: { SITE_ASSETS: JSON.stringify(assets), SITE_ASSET_ALIASES: JSON.stringify(assetAliases) },
  legalComments: "inline",
  logLevel: "info",
});
