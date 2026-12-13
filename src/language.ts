import * as vscode from "vscode";

import { LANGUAGE_ID } from "./clients.ts";

const GARMIN_EXTENSION = "garmin.monkey-c";

/**
 * Comment and bracket handling for Monkey C when Garmin's extension, which normally provides it
 * along with syntax highlighting, isn't installed. Registering it next to Garmin's would override it.
 */
export function registerFallbackLanguageConfiguration(): vscode.Disposable | undefined {
  if (vscode.extensions.getExtension(GARMIN_EXTENSION)) {
    return undefined;
  }

  return vscode.languages.setLanguageConfiguration(LANGUAGE_ID, {
    comments: { lineComment: "//", blockComment: ["/*", "*/"] },
    brackets: [
      ["{", "}"],
      ["[", "]"],
      ["(", ")"],
    ],
    autoClosingPairs: [
      { open: "{", close: "}" },
      { open: "[", close: "]" },
      { open: "(", close: ")" },
      { open: '"', close: '"', notIn: [vscode.SyntaxTokenType.String] },
      { open: "/*", close: " */", notIn: [vscode.SyntaxTokenType.String] },
    ],
  });
}
