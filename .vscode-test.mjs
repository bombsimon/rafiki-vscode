import { defineConfig } from "@vscode/test-cli";

export default defineConfig({
  files: "out/integration/**/*.test.cjs",
  workspaceFolder: "test/fixtures/workspace",
  // Other extensions would register their own Monkey C formatters and diagnostics.
  launchArgs: ["--disable-extensions"],
  mocha: { timeout: 60_000 },
});
