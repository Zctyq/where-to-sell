import { build } from "esbuild";

export async function loadModule(entry) {
  const bundle = await build({
    entryPoints: [entry], bundle: true, format: "esm", platform: "node", write: false,
  });
  const code = Buffer.from(bundle.outputFiles[0].contents).toString("base64");
  return import(`data:text/javascript;base64,${code}`);
}
