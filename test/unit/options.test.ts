import assert from "node:assert/strict";
import * as os from "node:os";
import * as path from "node:path";
import { describe, it } from "node:test";

import { initializationOptions, resolvePath, serverArguments } from "../../src/options.ts";

describe("initializationOptions", () => {
  it("sends nothing when nothing is set so rafiki.toml applies", () => {
    assert.deepEqual(
      initializationOptions(() => null),
      {},
    );
  });

  it("sends only the settings that have a value", () => {
    const settings: Record<string, unknown> = {
      "format.lineWidth": 80,
      "format.alignment": null,
      "format.shortArrayElementWidth": 0,
    };

    assert.deepEqual(
      initializationOptions((key) => settings[key]),
      { lineWidth: 80, shortArrayElementWidth: 0 },
    );
  });

  it("keeps an explicit false", () => {
    assert.deepEqual(
      initializationOptions((key) => (key === "format.alignment" ? false : undefined)),
      { alignment: false },
    );
  });
});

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
