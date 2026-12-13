import { execFile } from "node:child_process";
import { promisify } from "node:util";

import * as vscode from "vscode";

import { resolvePath } from "../options.ts";
import { ServerInstaller } from "./installer.ts";

const execFileAsync = promisify(execFile);

const LAST_UPDATE_CHECK = "rafiki.lastUpdateCheck";
const UPDATE_INTERVAL_MS = 24 * 60 * 60 * 1000;

export type UpdateResult = "updated" | "current" | "disabled";

export interface ResolvedBinary {
  path: string;
  /** Whether the extension downloaded it, as opposed to the user pointing at their own. */
  managed: boolean;
}

/** Decides which `rafiki` binary runs, downloading and updating the managed one as needed. */
export class ServerBinary {
  readonly #context: vscode.ExtensionContext;
  readonly #log: vscode.LogOutputChannel;
  readonly #installer: ServerInstaller;

  constructor(context: vscode.ExtensionContext, log: vscode.LogOutputChannel) {
    this.#context = context;
    this.#log = log;
    this.#installer = new ServerInstaller({ storageDirectory: context.globalStorageUri.fsPath });
  }

  /**
   * The binary to run. A managed binary that is already installed is returned straight away, so
   * an update check never delays starting the server.
   */
  async resolve(): Promise<ResolvedBinary> {
    const configuration = vscode.workspace.getConfiguration("rafiki");
    const custom = resolvePath(configuration.get<string>("path", ""), undefined);
    if (custom) {
      this.#log.info(`Using rafiki from rafiki.path: ${custom}`);

      return { path: custom, managed: false };
    }

    const pinned = configuration.get<string>("version", "latest");
    if (pinned !== "latest") {
      return { path: await this.#ensureInstalled(pinned), managed: true };
    }

    const installed = await this.#installer.newestInstalled();
    if (installed) {
      return { path: this.#installer.binaryPath(installed), managed: true };
    }

    const latest = await this.#installer.latestRelease();
    await this.#markChecked();

    return { path: await this.#ensureInstalled(latest), managed: true };
  }

  /**
   * Install the latest release when it's newer than the installed one. Without `force`, GitHub is
   * asked at most once a day.
   */
  async update(force: boolean): Promise<UpdateResult> {
    const configuration = vscode.workspace.getConfiguration("rafiki");
    if (configuration.get<string>("path") || configuration.get<string>("version") !== "latest") {
      return "disabled";
    }

    const lastCheck = this.#context.globalState.get<number>(LAST_UPDATE_CHECK, 0);
    if (!force && Date.now() - lastCheck < UPDATE_INTERVAL_MS) {
      return "current";
    }

    const [latest, installed] = await Promise.all([
      this.#installer.latestRelease(),
      this.#installer.newestInstalled(),
    ]);
    await this.#markChecked();

    if (latest === installed) {
      this.#log.info(`rafiki ${latest} is the latest release`);

      return "current";
    }

    await this.#ensureInstalled(latest);
    await this.#installer.removeAllExcept(latest);

    return "updated";
  }

  /** The output of `rafiki --version`, like `rafiki 0.4.1`. */
  async version(binary: ResolvedBinary): Promise<string> {
    const { stdout } = await execFileAsync(binary.path, ["--version"], { timeout: 10_000 });

    return stdout.trim();
  }

  async #ensureInstalled(version: string): Promise<string> {
    if (await this.#installer.isInstalled(version)) {
      return this.#installer.binaryPath(version);
    }

    return vscode.window.withProgress(
      {
        location: vscode.ProgressLocation.Notification,
        title: `Downloading rafiki ${version}`,
      },
      async () => {
        this.#log.info(`Downloading rafiki ${version}`);
        const binaryPath = await this.#installer.install(version);
        this.#log.info(`Installed rafiki ${version} to ${binaryPath}`);

        return binaryPath;
      },
    );
  }

  async #markChecked(): Promise<void> {
    await this.#context.globalState.update(LAST_UPDATE_CHECK, Date.now());
  }
}
