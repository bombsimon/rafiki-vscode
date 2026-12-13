import * as assert from "node:assert/strict";
import * as path from "node:path";

import * as vscode from "vscode";

import type { RafikiApi } from "../../src/extension.ts";

const EXTENSION_ID = "ssawert.rafiki";

function fixture(name: string): vscode.Uri {
  const folder = vscode.workspace.workspaceFolders?.[0];
  assert.ok(folder, "the fixture workspace is open");

  return vscode.Uri.file(path.join(folder.uri.fsPath, "source", name));
}

/** Resolves with the document's diagnostics once the server has published some. */
async function diagnosticsFor(uri: vscode.Uri): Promise<vscode.Diagnostic[]> {
  const current = vscode.languages.getDiagnostics(uri);
  if (current.length > 0) {
    return current;
  }

  return new Promise((resolve) => {
    const subscription = vscode.languages.onDidChangeDiagnostics((event) => {
      const diagnostics = vscode.languages.getDiagnostics(uri);
      if (
        event.uris.some((changed) => changed.toString() === uri.toString()) &&
        diagnostics.length > 0
      ) {
        subscription.dispose();
        resolve(diagnostics);
      }
    });
  });
}

/** The document's text with `edits` applied, leaving the document itself untouched. */
function applyEdits(document: vscode.TextDocument, edits: vscode.TextEdit[]): string {
  const text = document.getText();
  const byOffset = edits
    .map((edit) => ({
      start: document.offsetAt(edit.range.start),
      end: document.offsetAt(edit.range.end),
      newText: edit.newText,
    }))
    .sort((left, right) => right.start - left.start);

  return byOffset.reduce(
    (result, edit) => result.slice(0, edit.start) + edit.newText + result.slice(edit.end),
    text,
  );
}

suite("rafiki", () => {
  let document: vscode.TextDocument;

  suiteSetup(async () => {
    // Lets a local build be tested without downloading a release. Always written, since user
    // settings outlive a test run.
    await vscode.workspace
      .getConfiguration("rafiki")
      .update("path", process.env["RAFIKI_PATH"], vscode.ConfigurationTarget.Global);

    const extension = vscode.extensions.getExtension<RafikiApi>(EXTENSION_ID);
    assert.ok(extension, `${EXTENSION_ID} is installed`);
    await (
      await extension.activate()
    ).ready;

    document = await vscode.workspace.openTextDocument(fixture("Example.mc"));
    await vscode.window.showTextDocument(document);
  });

  test("registers .mc files as Monkey C", () => {
    assert.equal(document.languageId, "monkeyc");
  });

  test("is the default Monkey C formatter", () => {
    const editor = vscode.workspace.getConfiguration("editor", { languageId: "monkeyc" });

    assert.equal(editor.get("defaultFormatter"), EXTENSION_ID);
  });

  test("publishes lint findings tagged with their rule", async () => {
    const diagnostics = await diagnosticsFor(document.uri);
    const finding = diagnostics.find((diagnostic) => diagnostic.code === "compound-assignment");

    assert.ok(finding, JSON.stringify(diagnostics));
    assert.equal(finding.severity, vscode.DiagnosticSeverity.Warning);
  });

  test("formats the document", async () => {
    const edits = await vscode.commands.executeCommand<vscode.TextEdit[]>(
      "vscode.executeFormatDocumentProvider",
      document.uri,
      { tabSize: 4, insertSpaces: true },
    );

    assert.equal(
      applyEdits(document, edits),
      "function increment(value) {\n    value = value + 1;\n    return value;\n}\n",
    );
  });

  test("offers fixing every finding at once", async () => {
    await diagnosticsFor(document.uri);
    const actions = await vscode.commands.executeCommand<vscode.CodeAction[]>(
      "vscode.executeCodeActionProvider",
      document.uri,
      new vscode.Range(0, 0, 0, 0),
      vscode.CodeActionKind.SourceFixAll.value,
    );

    assert.deepEqual(
      actions.map((action) => action.title),
      ["Fix all auto-fixable lint problems"],
    );
  });

  test("offers a quick fix and an ignore comment for a finding", async () => {
    const [finding] = await diagnosticsFor(document.uri);
    assert.ok(finding);

    const actions = await vscode.commands.executeCommand<vscode.CodeAction[]>(
      "vscode.executeCodeActionProvider",
      document.uri,
      finding.range,
      vscode.CodeActionKind.QuickFix.value,
    );
    const titles = actions.map((action) => action.title);

    assert.ok(
      titles.some((title) => title.startsWith("Fix: ")),
      JSON.stringify(titles),
    );
    assert.ok(
      titles.includes("Ignore `compound-assignment` with a comment"),
      JSON.stringify(titles),
    );
  });
});
