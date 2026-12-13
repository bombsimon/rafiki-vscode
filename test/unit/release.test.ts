import assert from "node:assert/strict";
import { describe, it } from "node:test";

import {
  archiveName,
  binaryName,
  newestVersion,
  parseChecksum,
  parseVersion,
  targetTriple,
} from "../../src/server/release.ts";

describe("targetTriple", () => {
  it("maps every platform rafiki is released for", () => {
    assert.equal(targetTriple("darwin", "arm64"), "aarch64-apple-darwin");
    assert.equal(targetTriple("darwin", "x64"), "x86_64-apple-darwin");
    assert.equal(targetTriple("linux", "arm64"), "aarch64-unknown-linux-gnu");
    assert.equal(targetTriple("linux", "x64"), "x86_64-unknown-linux-gnu");
    assert.equal(targetTriple("win32", "x64"), "x86_64-pc-windows-msvc");
  });

  it("runs the x64 build on Windows on ARM", () => {
    assert.equal(targetTriple("win32", "arm64"), "x86_64-pc-windows-msvc");
  });

  it("has nothing for other platforms", () => {
    assert.equal(targetTriple("freebsd", "x64"), undefined);
    assert.equal(targetTriple("linux", "arm"), undefined);
  });
});

describe("archiveName", () => {
  it("uses zip on Windows and tar.xz elsewhere", () => {
    assert.equal(archiveName("x86_64-pc-windows-msvc"), "rafiki-x86_64-pc-windows-msvc.zip");
    assert.equal(archiveName("aarch64-apple-darwin"), "rafiki-aarch64-apple-darwin.tar.xz");
  });
});

describe("binaryName", () => {
  it("adds .exe on Windows", () => {
    assert.equal(binaryName("win32"), "rafiki.exe");
    assert.equal(binaryName("linux"), "rafiki");
  });
});

describe("parseVersion", () => {
  it("accepts plain and v-prefixed versions", () => {
    assert.deepEqual(parseVersion("0.4.1"), [0, 4, 1]);
    assert.deepEqual(parseVersion("v1.12.0"), [1, 12, 0]);
  });

  it("rejects anything else", () => {
    assert.equal(parseVersion("latest"), undefined);
    assert.equal(parseVersion("1.2"), undefined);
    assert.equal(parseVersion(".staging-abc"), undefined);
  });
});

describe("newestVersion", () => {
  it("compares numerically and skips non-versions", () => {
    assert.equal(newestVersion(["0.9.0", ".staging-x", "0.10.0", "0.4.1"]), "0.10.0");
    assert.equal(newestVersion([]), undefined);
  });
});

describe("parseChecksum", () => {
  const digest = "1d8bc9f896a27a4bb8592ae690b4ee2c4c98b77de8f157a23969e1d3ff870c45";

  it("reads the digest of a sha256sum line", () => {
    assert.equal(parseChecksum(`${digest} *rafiki-aarch64-apple-darwin.tar.xz\n`), digest);
  });

  it("rejects text that isn't a digest", () => {
    assert.equal(parseChecksum("Not Found"), undefined);
    assert.equal(parseChecksum(""), undefined);
  });
});
