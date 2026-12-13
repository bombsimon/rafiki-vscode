// Starts VS Code with its own settings and extensions, separate from your normal setup, and
// this extension loaded from source.
import { spawnSync } from "node:child_process";
import console from "node:console";
import * as fs from "node:fs";
import * as path from "node:path";
import process from "node:process";

// Garmin's extension provides the syntax highlighting rafiki doesn't.
const DEFAULT_EXTENSIONS = ["garmin.monkey-c"];
const DEFAULT_SETTINGS = {
  "[monkeyc]": {
    "editor.formatOnSave": true,
    "editor.codeActionsOnSave": { "source.fixAll": "explicit" },
  },
};
const COMPANIONS = ["markw65.prettier-extension-monkeyc"];

const root = path.resolve(import.meta.dirname, "..");
const profile = path.join(root, ".vscode-dev");
const extensionsDirectory = path.join(profile, "extensions");
const personalExtensionsFile = path.join(root, ".dev-extensions");
const personalSettingsFile = path.join(root, ".dev-settings.json");
const args = process.argv.slice(2);
const folder = path.resolve(
  args.find((arg) => !arg.startsWith("--")) ?? path.join(root, "test/fixtures/workspace"),
);

/**
 * @param {string[]} codeArgs
 * @returns {string}
 */
function code(codeArgs, { capture = false } = {}) {
  // `code` is a script on Windows, which only runs through a shell.
  const result = spawnSync("code", codeArgs, {
    stdio: capture ? ["ignore", "pipe", "inherit"] : "inherit",
    shell: process.platform === "win32",
    encoding: "utf8",
  });

  if (result.error || result.status !== 0) {
    console.error("Failed to run `code`. Is the VS Code command line installed on PATH?");
    process.exit(1);
  }

  return result.stdout;
}

/**
 * Your own extensions for the dev window, one ID per line, kept out of git.
 *
 * @returns {string[]}
 */
function personalExtensions() {
  if (!fs.existsSync(personalExtensionsFile)) {
    return [];
  }

  return fs
    .readFileSync(personalExtensionsFile, "utf8")
    .split("\n")
    .map((line) => line.replace(/#.*/, "").trim())
    .filter(Boolean);
}

/**
 * Your own settings for the dev window, kept out of git.
 *
 * @returns {Record<string, unknown>}
 */
function personalSettings() {
  if (!fs.existsSync(personalSettingsFile)) {
    return {};
  }

  try {
    return JSON.parse(fs.readFileSync(personalSettingsFile, "utf8"));
  } catch (error) {
    console.error(`${personalSettingsFile} isn't valid JSON: ${String(error)}`);
    process.exit(1);
  }
}

/**
 * Write the dev window's user settings: the defaults, then what was changed in the window, then
 * your own settings, which win so the file stays the place to configure the window. A settings
 * file with comments isn't valid JSON, so it's left alone rather than rewritten.
 */
function writeSettings() {
  const settingsFile = path.join(profile, "user-data", "User", "settings.json");
  /** @type {Record<string, unknown>} */
  let settings = {};

  if (fs.existsSync(settingsFile)) {
    try {
      settings = JSON.parse(fs.readFileSync(settingsFile, "utf8"));
    } catch {
      console.warn(`Not writing settings to ${settingsFile} since it isn't plain JSON`);

      return;
    }
  }

  const merged = { ...DEFAULT_SETTINGS, ...settings, ...personalSettings() };
  fs.mkdirSync(path.dirname(settingsFile), { recursive: true });
  fs.writeFileSync(settingsFile, `${JSON.stringify(merged, null, 2)}\n`);
}

writeSettings();

const wanted = [
  ...DEFAULT_EXTENSIONS,
  ...(args.includes("--with-companions") ? COMPANIONS : []),
  ...personalExtensions(),
];
const installed = new Set(
  code(["--extensions-dir", extensionsDirectory, "--list-extensions"], { capture: true })
    .split("\n")
    .map((line) => line.trim().toLowerCase()),
);

for (const extension of wanted.filter((id) => !installed.has(id.toLowerCase()))) {
  code(["--extensions-dir", extensionsDirectory, "--install-extension", extension]);
}

code([
  "--new-window",
  "--user-data-dir",
  path.join(profile, "user-data"),
  "--extensions-dir",
  extensionsDirectory,
  "--extensionDevelopmentPath",
  root,
  folder,
]);
