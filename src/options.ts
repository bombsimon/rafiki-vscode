import * as os from "node:os";
import * as path from "node:path";

/** The arguments to start the server with, given the `rafiki.config` setting. */
export function serverArguments(config: string, folder: string | undefined): string[] {
  const configPath = resolvePath(config, folder);

  return configPath ? ["server", "--config", configPath] : ["server"];
}

/** Expand `~` and resolve a relative path against `folder`, or `undefined` for an empty one. */
export function resolvePath(value: string, folder: string | undefined): string | undefined {
  const trimmed = value.trim();
  if (!trimmed) {
    return undefined;
  }

  const expanded =
    trimmed === "~" || trimmed.startsWith("~/")
      ? path.join(os.homedir(), trimmed.slice(1))
      : trimmed;

  if (path.isAbsolute(expanded) || !folder) {
    return expanded;
  }

  return path.resolve(folder, expanded);
}
