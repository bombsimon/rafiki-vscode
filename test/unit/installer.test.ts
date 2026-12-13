import assert from "node:assert/strict";
import { execFile } from "node:child_process";
import { createHash } from "node:crypto";
import * as fs from "node:fs/promises";
import * as http from "node:http";
import type { AddressInfo } from "node:net";
import * as os from "node:os";
import * as path from "node:path";
import { after, before, describe, it } from "node:test";
import { promisify } from "node:util";

import { InstallError, ServerInstaller } from "../../src/server/installer.ts";

const execFileAsync = promisify(execFile);

const TRIPLE = "aarch64-apple-darwin";
const ARCHIVE = `rafiki-${TRIPLE}.tar.xz`;

/** Serves a fake release laid out like the real ones on GitHub. */
class FakeReleaseServer {
  readonly files = new Map<string, Buffer>();
  latest = "0.4.1";
  readonly #server = http.createServer((request, response) => {
    if (request.url === "/releases/latest") {
      response.writeHead(302, { location: `${this.url}/releases/tag/${this.latest}` }).end();

      return;
    }

    const body = this.files.get(request.url ?? "");
    response.writeHead(body ? 200 : 404).end(body ?? "Not Found");
  });

  get url(): string {
    const { port } = this.#server.address() as AddressInfo;

    return `http://127.0.0.1:${port}`;
  }

  async listen(): Promise<void> {
    await new Promise<void>((resolve) => this.#server.listen(0, "127.0.0.1", resolve));
  }

  async close(): Promise<void> {
    await new Promise((resolve) => this.#server.close(resolve));
  }
}

async function temporaryDirectory(): Promise<string> {
  return fs.mkdtemp(path.join(os.tmpdir(), "rafiki-vscode-test-"));
}

/** A `tar.xz` holding `rafiki-<triple>/rafiki`, the layout cargo-dist publishes. */
async function releaseArchive(script: string): Promise<Buffer> {
  const directory = await temporaryDirectory();
  const content = path.join(directory, `rafiki-${TRIPLE}`);
  await fs.mkdir(content);
  await fs.writeFile(path.join(content, "rafiki"), script);
  await execFileAsync("tar", ["-cJf", ARCHIVE, `rafiki-${TRIPLE}`], { cwd: directory });
  const archive = await fs.readFile(path.join(directory, ARCHIVE));
  await fs.rm(directory, { recursive: true });

  return archive;
}

function checksum(bytes: Buffer): Buffer {
  return Buffer.from(`${createHash("sha256").update(bytes).digest("hex")} *${ARCHIVE}\n`);
}

describe("ServerInstaller", { skip: process.platform === "win32" }, () => {
  const server = new FakeReleaseServer();
  let storageDirectory: string;

  const installer = () =>
    new ServerInstaller({
      storageDirectory,
      platform: "darwin",
      arch: "arm64",
      releasesUrl: `${server.url}/releases`,
    });

  before(async () => {
    await server.listen();
    storageDirectory = await temporaryDirectory();

    for (const version of ["0.4.0", "0.4.1"]) {
      const archive = await releaseArchive(`#!/bin/sh\necho "rafiki ${version}"\n`);
      server.files.set(`/releases/download/${version}/${ARCHIVE}`, archive);
      server.files.set(`/releases/download/${version}/${ARCHIVE}.sha256`, checksum(archive));
    }
  });

  after(async () => {
    await server.close();
    await fs.rm(storageDirectory, { recursive: true, force: true });
  });

  it("reads the latest release from where it redirects", async () => {
    assert.equal(await installer().latestRelease(), "0.4.1");
  });

  it("refuses a redirect that isn't to a release", async () => {
    server.latest = "not-a-version";

    try {
      await assert.rejects(installer().latestRelease(), InstallError);
    } finally {
      server.latest = "0.4.1";
    }
  });

  it("installs a runnable binary and finds it again", async () => {
    const binary = await installer().install("0.4.0");
    const { stdout } = await execFileAsync(binary);

    assert.equal(stdout.trim(), "rafiki 0.4.0");
    assert.equal(await installer().newestInstalled(), "0.4.0");
  });

  it("prefers the newest installed version and removes the others", async () => {
    await installer().install("0.4.1");
    assert.equal(await installer().newestInstalled(), "0.4.1");

    await installer().removeAllExcept("0.4.1");
    assert.equal(await installer().isInstalled("0.4.0"), false);
    assert.equal(await installer().isInstalled("0.4.1"), true);
  });

  it("refuses an archive that doesn't match its checksum", async () => {
    const archive = await releaseArchive("#!/bin/sh\necho tampered\n");
    server.files.set(`/releases/download/9.9.9/${ARCHIVE}`, archive);
    server.files.set(`/releases/download/9.9.9/${ARCHIVE}.sha256`, checksum(Buffer.from("other")));

    await assert.rejects(installer().install("9.9.9"), InstallError);
    assert.equal(await installer().isInstalled("9.9.9"), false);
  });

  it("reports a missing release", async () => {
    await assert.rejects(installer().install("0.0.1"), /404/);
  });

  it("reports a platform without a release", async () => {
    const unsupported = new ServerInstaller({ storageDirectory, platform: "freebsd", arch: "x64" });

    await assert.rejects(unsupported.install("0.4.1"), /no release for freebsd-x64/);
  });
});
