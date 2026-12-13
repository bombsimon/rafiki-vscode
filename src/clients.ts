import * as vscode from "vscode";
import { LanguageClient, type DocumentSelector } from "vscode-languageclient/node";

import { initializationOptions, serverArguments } from "./options.ts";
import type { ResolvedBinary } from "./server/binary.ts";

export const LANGUAGE_ID = "monkeyc";

/** Key for the client serving untitled documents, or files when no folder is open. */
const DEFAULT_CLIENT = "";

/**
 * Runs one server per workspace folder, since the server reads the `rafiki.toml` of the single
 * root it's given. Servers start lazily when a Monkey C document in their folder opens.
 */
export class ClientManager implements vscode.Disposable {
  readonly #log: vscode.LogOutputChannel;
  readonly #clients = new Map<string, Promise<LanguageClient | undefined>>();
  #binary: ResolvedBinary | undefined;

  constructor(log: vscode.LogOutputChannel) {
    this.#log = log;
  }

  get binary(): ResolvedBinary | undefined {
    return this.#binary;
  }

  /** Use `binary` from now on, restarting any running server. */
  async setBinary(binary: ResolvedBinary): Promise<void> {
    this.#binary = binary;
    await this.restart();
  }

  /** Start the server for the document's folder if it isn't running. */
  async open(document: vscode.TextDocument): Promise<void> {
    if (document.languageId !== LANGUAGE_ID || !this.#binary) {
      return;
    }

    const folder = this.#folderFor(document.uri);
    if (folder === null) {
      return;
    }

    const key = folder?.uri.toString() ?? DEFAULT_CLIENT;
    if (!this.#clients.has(key)) {
      this.#clients.set(key, this.#start(this.#binary, folder));
    }

    await this.#clients.get(key);
  }

  /** Restart the server of `folder`, or every server, picking up changed settings. */
  async restart(folder?: vscode.WorkspaceFolder): Promise<void> {
    await this.stop(folder);
    await Promise.all(vscode.workspace.textDocuments.map((document) => this.open(document)));
  }

  async stop(folder?: vscode.WorkspaceFolder): Promise<void> {
    const keys = folder ? [folder.uri.toString()] : [...this.#clients.keys()];

    await Promise.all(
      keys.map(async (key) => {
        const client = await this.#clients.get(key);
        this.#clients.delete(key);
        await client?.dispose();
      }),
    );
  }

  /** Whether `event` changes how a server has to be started. */
  static affectsServer(event: vscode.ConfigurationChangeEvent): boolean {
    return ["rafiki.config", "rafiki.format"].some((section) =>
      event.affectsConfiguration(section),
    );
  }

  dispose(): void {
    void this.stop();
  }

  /**
   * The folder whose server handles `uri`: `undefined` for the default server and `null` when no
   * server should, which is a file outside every folder of an open workspace.
   */
  #folderFor(uri: vscode.Uri): vscode.WorkspaceFolder | undefined | null {
    if (uri.scheme === "untitled") {
      return undefined;
    }

    if (uri.scheme !== "file") {
      return null;
    }

    const folder = vscode.workspace.getWorkspaceFolder(uri);
    if (folder) {
      return folder;
    }

    return vscode.workspace.workspaceFolders?.length ? null : undefined;
  }

  async #start(
    binary: ResolvedBinary,
    folder: vscode.WorkspaceFolder | undefined,
  ): Promise<LanguageClient | undefined> {
    const configuration = vscode.workspace.getConfiguration("rafiki", folder);
    const args = serverArguments(configuration.get<string>("config", ""), folder?.uri.fsPath);

    const documentSelector: DocumentSelector = folder
      ? [
          {
            scheme: "file",
            language: LANGUAGE_ID,
            pattern: { baseUri: folder.uri.toString(), pattern: "**/*" },
          },
        ]
      : [
          { scheme: "untitled", language: LANGUAGE_ID },
          ...(vscode.workspace.workspaceFolders?.length
            ? []
            : [{ scheme: "file", language: LANGUAGE_ID }]),
        ];

    const name = folder ? `rafiki (${folder.name})` : "rafiki";
    const client = new LanguageClient(
      "rafiki",
      name,
      {
        command: binary.path,
        args,
        ...(folder && { options: { cwd: folder.uri.fsPath } }),
      },
      {
        documentSelector,
        ...(folder && { workspaceFolder: folder }),
        outputChannel: this.#log,
        initializationOptions: initializationOptions((key) => configuration.get(key)),
      },
    );

    this.#log.info(`Starting ${name}: ${binary.path} ${args.join(" ")}`);

    try {
      await client.start();

      return client;
    } catch (error) {
      this.#log.error(`Failed to start ${name}: ${String(error)}`);
      void client.dispose();

      return undefined;
    }
  }
}
