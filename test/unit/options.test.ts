import assert from "node:assert/strict";
import * as os from "node:os";
import * as path from "node:path";
import { describe, it } from "node:test";

import { resolvePath, serverArguments } from "../../src/options.ts";

describe("serverArguments", () => {
  it("discovers rafiki.toml without a config setting", () => {
    assert.deepEqual(serverArguments("", "/work"), ["server"]);
  });

  it("passes a config path relative to the folder", () => {
    assert.deepEqual(serverArguments("conf/rafiki.toml", "/work"), [
      "server",
      "--config",
      path.resolve("/work", "conf/rafiki.toml"),
    ]);
  });
});

describe("resolvePath", () => {
  it("expands the home directory", () => {
    assert.equal(resolvePath("~/bin/rafiki", undefined), path.join(os.homedir(), "bin/rafiki"));
  });

  it("treats whitespace as unset", () => {
    assert.equal(resolvePath("  ", "/work"), undefined);
  });

  it("leaves a relative path alone without a folder", () => {
    assert.equal(resolvePath("rafiki", undefined), "rafiki");
  });
});
