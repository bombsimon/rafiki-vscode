import process from "node:process";

import * as esbuild from "esbuild";

const production = process.argv.includes("--production");
const watch = process.argv.includes("--watch");
const tests = process.argv.includes("--tests");

/** @type {import("esbuild").BuildOptions} */
const shared = {
  bundle: true,
  format: "cjs",
  platform: "node",
  target: "node22",
  // Provided by the extension host at runtime.
  external: ["vscode"],
  sourcemap: !production,
  minify: production,
  logLevel: "info",
};

const builds = [
  {
    ...shared,
    entryPoints: ["src/extension.ts"],
    outfile: "dist/extension.cjs",
  },
];

if (tests) {
  builds.push({
    ...shared,
    entryPoints: ["test/integration/*.test.ts"],
    outdir: "out/integration",
    outExtension: { ".js": ".cjs" },
    external: ["vscode", "mocha"],
  });
}

if (watch) {
  const contexts = await Promise.all(builds.map((options) => esbuild.context(options)));
  await Promise.all(contexts.map((context) => context.watch()));
} else {
  await Promise.all(builds.map((options) => esbuild.build(options)));
}
