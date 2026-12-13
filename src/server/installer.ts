import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import * as path from "node:path";
import { promisify } from "node:util";

import {
  REPOSITORY,
  archiveName,
  binaryName,
  newestVersion,
  parseChecksum,
  parseVersion,
  targetTriple,
} from "./release.ts";

const execFileAsync = promisify(execFile);

export interface InstallerOptions {
  /** Directory the installer owns: every version is unpacked below it. */
  storageDirectory: string;
  platform?: NodeJS.Platform;
  arch?: string;
  apiUrl?: string;
  downloadUrl?: string;
  signal?: AbortSignal;
}

export class InstallError extends Error {
  override name = "InstallError";
}

/**
 * Downloads `rafiki` releases from GitHub into a directory the extension owns, so the binary runs
 * without the user installing anything or granting it access elsewhere.
 */
export class ServerInstaller {
  readonly platform: NodeJS.Platform;
  readonly #storageDirectory: string;
  readonly #arch: string;
  readonly #apiUrl: string;
  readonly #downloadUrl: string;
  readonly #signal: AbortSignal | undefined;

  constructor(options: InstallerOptions) {
    this.#storageDirectory = options.storageDirectory;
    this.platform = options.platform ?? process.platform;
    this.#arch = options.arch ?? process.arch;
    this.#apiUrl = options.apiUrl ?? `https://api.github.com/repos/${REPOSITORY}`;
    this.#downloadUrl = options.downloadUrl ?? `https://github.com/${REPOSITORY}/releases/download`;
    this.#signal = options.signal;
  }

  get #versionsDirectory(): string {
    return path.join(this.#storageDirectory, "versions");
  }

  binaryPath(version: string): string {
    return path.join(this.#versionsDirectory, version, binaryName(this.platform));
  }

  async isInstalled(version: string): Promise<boolean> {
    try {
      await fs.access(this.binaryPath(version));

      return true;
    } catch {
      return false;
    }
  }

  /** The newest version already unpacked, if any. */
  async newestInstalled(): Promise<string | undefined> {
    let entries: string[];
    try {
      entries = await fs.readdir(this.#versionsDirectory);
    } catch {
      return undefined;
    }

    const installed = [];
    for (const entry of entries) {
      if (parseVersion(entry) && (await this.isInstalled(entry))) {
        installed.push(entry);
      }
    }

    return newestVersion(installed);
  }

  /** The version of the latest published release. */
  async latestRelease(): Promise<string> {
    const response = await this.#fetch(`${this.#apiUrl}/releases/latest`, {
      accept: "application/vnd.github+json",
      "x-github-api-version": "2022-11-28",
    });
    const release: unknown = await response.json();
    const tag =
      typeof release === "object" && release !== null && "tag_name" in release
        ? release.tag_name
        : undefined;

    if (typeof tag !== "string" || !parseVersion(tag)) {
      throw new InstallError(`unexpected latest release tag: ${String(tag)}`);
    }

    return tag.replace(/^v/, "");
  }

  /** Download, verify and unpack `version`, returning the binary's path. */
  async install(version: string): Promise<string> {
    const triple = targetTriple(this.platform, this.#arch);
    if (!triple) {
      throw new InstallError(
        `rafiki has no release for ${this.platform}-${this.#arch}. Build it from source and set \`rafiki.path\`.`,
      );
    }

    const archive = archiveName(triple);
    const archiveUrl = `${this.#downloadUrl}/${version}/${archive}`;
    const [archiveBytes, checksumText] = await Promise.all([
      this.#fetch(archiveUrl).then(async (response) => Buffer.from(await response.arrayBuffer())),
      this.#fetch(`${archiveUrl}.sha256`).then((response) => response.text()),
    ]);

    const expected = parseChecksum(checksumText);
    const actual = createHash("sha256").update(archiveBytes).digest("hex");
    if (expected !== actual) {
      throw new InstallError(
        `checksum mismatch for ${archive}: expected ${String(expected)}, got ${actual}`,
      );
    }

    await fs.mkdir(this.#versionsDirectory, { recursive: true });
    // Unpacking next to the final location keeps the rename below on one filesystem, so a
    // concurrent window never sees a half-written binary.
    const staging = await fs.mkdtemp(path.join(this.#versionsDirectory, ".staging-"));

    try {
      const archivePath = path.join(staging, archive);
      await fs.writeFile(archivePath, archiveBytes);
      await this.#extract(archivePath, staging);

      const unpacked = await findFile(staging, binaryName(this.platform));
      if (!unpacked) {
        throw new InstallError(`${archive} has no ${binaryName(this.platform)}`);
      }

      await fs.chmod(unpacked, 0o755);

      const target = path.dirname(this.binaryPath(version));
      const prepared = path.join(staging, "prepared");
      await fs.mkdir(prepared);
      await fs.rename(unpacked, path.join(prepared, binaryName(this.platform)));
      await fs.rm(target, { recursive: true, force: true });
      await fs.rename(prepared, target);
    } finally {
      await fs.rm(staging, { recursive: true, force: true });
    }

    return this.binaryPath(version);
  }

  /** Remove every installed version but `keep`, ignoring files another window still has open. */
  async removeAllExcept(keep: string): Promise<void> {
    let entries: string[];
    try {
      entries = await fs.readdir(this.#versionsDirectory);
    } catch {
      return;
    }

    await Promise.allSettled(
      entries
        .filter((entry) => entry !== keep && parseVersion(entry))
        .map((entry) =>
          fs.rm(path.join(this.#versionsDirectory, entry), { recursive: true, force: true }),
        ),
    );
  }

  async #extract(archivePath: string, directory: string): Promise<void> {
    // Windows ships bsdtar, which also reads zip, but a GNU tar from Git may come first on `PATH`.
    const tar =
      this.platform === "win32"
        ? path.join(process.env["SystemRoot"] ?? "C:\\Windows", "System32", "tar.exe")
        : "tar";

    try {
      await execFileAsync(tar, ["-xf", archivePath, "-C", directory], {
        ...(this.#signal && { signal: this.#signal }),
      });
    } catch (error) {
      throw new InstallError(`failed to unpack ${path.basename(archivePath)}: ${String(error)}`);
    }
  }

  async #fetch(url: string, headers: Record<string, string> = {}): Promise<Response> {
    const response = await fetch(url, {
      headers: { "user-agent": "rafiki-vscode", ...headers },
      ...(this.#signal && { signal: this.#signal }),
    });

    if (!response.ok) {
      throw new InstallError(`GET ${url} failed: ${response.status} ${response.statusText}`);
    }

    return response;
  }
}

async function findFile(directory: string, name: string): Promise<string | undefined> {
  const entries = await fs.readdir(directory, { recursive: true, withFileTypes: true });
  const match = entries.find((entry) => entry.isFile() && entry.name === name);

  return match && path.join(match.parentPath, match.name);
}
