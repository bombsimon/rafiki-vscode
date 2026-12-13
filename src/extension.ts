import * as vscode from "vscode";

import { ClientManager, LANGUAGE_ID } from "./clients.ts";
import { registerFallbackLanguageConfiguration } from "./language.ts";
import { ServerBinary } from "./server/binary.ts";

/** The extension's public API, used by the integration tests to wait for the server. */
export interface RafikiApi {
  ready: Promise<void>;
}

export function activate(context: vscode.ExtensionContext): RafikiApi {
  const log = vscode.window.createOutputChannel("rafiki", { log: true });
  const binary = new ServerBinary(context, log);
  const clients = new ClientManager(log);
  const status = vscode.languages.createLanguageStatusItem("rafiki", { language: LANGUAGE_ID });
  status.name = "rafiki";
  status.text = "rafiki";
  status.command = { title: "Show Output", command: "rafiki.showOutput" };

  context.subscriptions.push(log, clients, status);

  const fallbackLanguage = registerFallbackLanguageConfiguration();
  if (fallbackLanguage) {
    context.subscriptions.push(fallbackLanguage);
  }

  /** Start the servers, returning why they couldn't start after telling the user. */
  const start = async (): Promise<Error | undefined> => {
    status.busy = true;

    try {
      const resolved = await binary.resolve();
      await clients.setBinary(resolved);
      status.text = await binary.version(resolved);
      status.detail = resolved.managed ? "Downloaded by the extension" : resolved.path;
      status.severity = vscode.LanguageStatusSeverity.Information;

      return undefined;
    } catch (error) {
      const failure = error instanceof Error ? error : new Error(String(error));
      reportStartFailure(log, status, failure);

      return failure;
    } finally {
      status.busy = false;
    }
  };

  const update = async (force: boolean): Promise<void> => {
    try {
      const result = await binary.update(force);
      if (result === "updated") {
        await start();
        void vscode.window.showInformationMessage(`Updated to ${status.text}`);
      } else if (force && result === "current") {
        void vscode.window.showInformationMessage(`${status.text} is up to date`);
      } else if (force) {
        void vscode.window.showInformationMessage(
          "rafiki isn't updated automatically since `rafiki.path` or `rafiki.version` is set",
        );
      }
    } catch (error) {
      log.warn(`Update check failed: ${String(error)}`);

      if (force) {
        void vscode.window.showErrorMessage(
          `Failed to check for a rafiki update: ${String(error)}`,
        );
      }
    }
  };

  context.subscriptions.push(
    vscode.commands.registerCommand("rafiki.restartServer", start),
    vscode.commands.registerCommand("rafiki.updateServer", () => update(true)),
    vscode.commands.registerCommand("rafiki.showOutput", () => {
      log.show();
    }),
    vscode.workspace.onDidOpenTextDocument((document) => clients.open(document)),
    vscode.workspace.onDidChangeConfiguration((event) => {
      if (
        event.affectsConfiguration("rafiki.path") ||
        event.affectsConfiguration("rafiki.version")
      ) {
        void start();

        return;
      }

      if (ClientManager.affectsServer(event)) {
        void clients.restart();
      }
    }),
    vscode.workspace.onDidChangeWorkspaceFolders(async (event) => {
      await Promise.all(event.removed.map((folder) => clients.stop(folder)));
      // The default server only takes files when no folder is open, so it has to pick that up.
      await clients.restart();
    }),
    vscode.workspace.onDidGrantWorkspaceTrust(start),
    watchConfigFiles(clients),
  );

  const ready = start().then(async (failure) => {
    if (failure) {
      throw failure;
    }

    await update(false);
  });
  // Failures are already shown to the user, so only a caller of `ready` needs to see them.
  ready.catch(() => undefined);

  return { ready };
}

export function deactivate(): void {
  // Servers are stopped by disposing the context's subscriptions.
}

/** The server only reads `rafiki.toml` at startup, so a change restarts the folder's server. */
function watchConfigFiles(clients: ClientManager): vscode.Disposable {
  const watcher = vscode.workspace.createFileSystemWatcher("**/rafiki.toml");
  const restart = (uri: vscode.Uri) => {
    const folder = vscode.workspace.getWorkspaceFolder(uri);
    void clients.restart(folder);
  };

  watcher.onDidCreate(restart);
  watcher.onDidChange(restart);
  watcher.onDidDelete(restart);

  return watcher;
}

function reportStartFailure(
  log: vscode.LogOutputChannel,
  status: vscode.LanguageStatusItem,
  error: Error,
): void {
  const message = `Failed to start rafiki: ${error.message}`;
  log.error(message);
  status.text = "rafiki failed to start";
  status.severity = vscode.LanguageStatusSeverity.Error;

  void vscode.window
    .showErrorMessage(message, "Retry", "Open Settings", "Show Output")
    .then((choice) => {
      switch (choice) {
        case "Retry":
          return vscode.commands.executeCommand("rafiki.restartServer");
        case "Open Settings":
          return vscode.commands.executeCommand("workbench.action.openSettings", "rafiki.");
        case "Show Output":
          log.show();

          return undefined;
        default:
          return undefined;
      }
    });
}
