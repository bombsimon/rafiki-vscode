import * as os from "node:os";
import * as path from "node:path";

/** The formatter settings the server reads from `initializationOptions`. */
export interface InitializationOptions {
  lineWidth?: number;
  alignment?: boolean;
  shortArrayElementWidth?: number;
}

/** Reads a setting below `rafiki.`, returning `undefined` or `null` when it isn't set. */
export type SettingReader = (key: string) => unknown;

/**
 * Only settings the user gave a value are sent, since anything sent here beats `rafiki.toml` and
 * an unset key must fall through to the file.
 */
export function initializationOptions(read: SettingReader): InitializationOptions {
  const options: InitializationOptions = {};

  const lineWidth = read("format.lineWidth");
  if (typeof lineWidth === "number") {
    options.lineWidth = lineWidth;
  }

  const alignment = read("format.alignment");
  if (typeof alignment === "boolean") {
    options.alignment = alignment;
  }

  const shortArrayElementWidth = read("format.shortArrayElementWidth");
  if (typeof shortArrayElementWidth === "number") {
    options.shortArrayElementWidth = shortArrayElementWidth;
  }

  return options;
}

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
