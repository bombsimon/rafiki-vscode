export const REPOSITORY = "bombsimon/monkey-c-rs";

export type Version = readonly [major: number, minor: number, patch: number];

/**
 * The Rust target triple of the release built for a platform, or `undefined` when there is none.
 * Windows on ARM gets the x64 build since it runs under emulation.
 */
export function targetTriple(platform: NodeJS.Platform, arch: string): string | undefined {
  if (platform === "darwin" && arch === "arm64") {
    return "aarch64-apple-darwin";
  }

  if (platform === "darwin" && arch === "x64") {
    return "x86_64-apple-darwin";
  }

  if (platform === "linux" && arch === "arm64") {
    return "aarch64-unknown-linux-gnu";
  }

  if (platform === "linux" && arch === "x64") {
    return "x86_64-unknown-linux-gnu";
  }

  if (platform === "win32" && (arch === "x64" || arch === "arm64")) {
    return "x86_64-pc-windows-msvc";
  }

  return undefined;
}

export function archiveName(triple: string): string {
  const extension = triple.includes("windows") ? "zip" : "tar.xz";

  return `rafiki-${triple}.${extension}`;
}

export function binaryName(platform: NodeJS.Platform): string {
  return platform === "win32" ? "rafiki.exe" : "rafiki";
}

/** Release tags are plain versions like `0.4.1`, though a leading `v` is accepted. */
export function parseVersion(text: string): Version | undefined {
  const match = /^v?(\d+)\.(\d+)\.(\d+)$/.exec(text.trim());
  if (!match) {
    return undefined;
  }

  return [Number(match[1]), Number(match[2]), Number(match[3])];
}

export function formatVersion(version: Version): string {
  return version.join(".");
}

export function compareVersions(left: Version, right: Version): number {
  return left[0] - right[0] || left[1] - right[1] || left[2] - right[2];
}

/** The newest of `versions`, ignoring anything that isn't a version. */
export function newestVersion(versions: Iterable<string>): string | undefined {
  let newest: Version | undefined;

  for (const text of versions) {
    const version = parseVersion(text);
    if (version && (!newest || compareVersions(version, newest) > 0)) {
      newest = version;
    }
  }

  return newest && formatVersion(newest);
}

/** The hex digest from a `<digest> *<file>` checksum file, as `sha256sum` writes them. */
export function parseChecksum(text: string): string | undefined {
  const digest = text.trim().split(/\s+/)[0]?.toLowerCase();

  return digest && /^[0-9a-f]{64}$/.test(digest) ? digest : undefined;
}
