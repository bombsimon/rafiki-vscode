# rafiki for VS Code

Formatting and linting for Monkey C, powered by the language server in [rafiki].

- Lint findings and syntax errors as you type, tagged with their rule name.
  Code that does nothing, like an unused variable, is drawn faded.
- Formatting of the whole file, for example on save.
- Quick fixes for lint findings, and a quick fix to silence one with a
  `rafiki: ignore` comment.
- Fix all safe findings at once with `source.fixAll`, for example on save.

The extension is meant to run next to [Garmin's Monkey C extension][garmin],
which provides syntax highlighting, building and code navigation, and next to
[Prettier Monkey C][prettier-monkeyc] if you use its optimizer. Neither is
required.

## Getting started

Install the extension and open a `.mc` file. The first time, the extension
downloads the latest `rafiki` release for your platform from [GitHub][releases],
checks its SHA-256 checksum and keeps it in the extension's own storage. It then
looks for a new release once a day. Nothing has to be installed or added to
your `PATH`.

The language server reads the same `rafiki.toml` as the command line, found
from the root of each workspace folder. See [Configuration][configuration].

## Formatting

The extension makes itself the default formatter for Monkey C, which is what
you want if Prettier Monkey C is also installed since both offer to format
`.mc` files. Prettier Monkey C's optimizer, analysis and other features keep
working.

Formatting on save is off by default, as for every language in VS Code. Turn it
on with:

```jsonc
"[monkeyc]": {
  "editor.formatOnSave": true
}
```

If you set a different formatter yourself, switch back by adding
`"editor.defaultFormatter": "ssawert.rafiki"` there too.

A file with a syntax error can't be formatted, so formatting does nothing
until the error is fixed.

## Fix on save

Fixing on save is off by default. Turn it on with:

```jsonc
"[monkeyc]": {
  "editor.codeActionsOnSave": {
    "source.fixAll": "explicit"
  }
}
```

Only fixes that keep the code doing the same thing are applied. Unsafe fixes
are only offered one at a time as quick fixes. With formatting on save too, the
fixes are applied first and the result is formatted.

## Settings

| Setting                                | Default  | Description                                                                                      |
| -------------------------------------- | -------- | ------------------------------------------------------------------------------------------------ |
| `rafiki.path`                          | `""`     | Run this `rafiki` binary instead of downloading one.                                             |
| `rafiki.version`                       | `latest` | Release to download, like `0.4.1`. `latest` checks for a new one daily.                          |
| `rafiki.config`                        | `""`     | Use this `rafiki.toml` instead of discovering one. Relative paths start at the workspace folder. |
| `rafiki.format.lineWidth`              | unset    | Overrides `line-width` from `rafiki.toml`.                                                       |
| `rafiki.format.alignment`              | unset    | Overrides `alignment` from `rafiki.toml`.                                                        |
| `rafiki.format.shortArrayElementWidth` | unset    | Overrides `short-array-element-width` from `rafiki.toml`.                                        |
| `rafiki.trace.server`                  | `off`    | Log the messages between VS Code and the server to the `rafiki` output.                          |

Every other setting is read from `rafiki.toml`, so a project formats and lints
the same from the editor as from the command line. The server restarts by
itself when `rafiki.toml` or one of these settings changes.

## Commands

- **rafiki: Restart Language Server**
- **rafiki: Check for Language Server Update**
- **rafiki: Show Output**

## Good to know

- Each workspace folder gets its own server so it reads its own `rafiki.toml`.
  Untitled files, and files when no folder is open, use the defaults. A file
  outside every folder of an open workspace isn't checked.
- In an untrusted workspace, a `rafiki.path` set by the workspace is ignored, so
  a project can't make VS Code run a binary of its choosing.
- Releases exist for macOS, Linux (glibc) and Windows on x64 and ARM64. On other
  platforms, build `rafiki` from source and set `rafiki.path`.
- If Garmin's extension isn't installed, this extension still sets up comments
  and brackets for Monkey C, but there's no syntax highlighting.

## Development

```sh
npm install
npm run build          # or `npm run watch`, then F5 to launch an Extension Development Host
npm run typecheck
npm run lint
npm run test:unit
npm run test:integration
```

To try the extension by hand, `npm run dev` builds it and opens a separate VS Code
window with its own settings and extensions in `.vscode-dev/`, and the extension
loaded from source. It opens the test fixture by default. Pass a folder to open
something else, and `--with-companions` to also install Prettier Monkey C into
that window, like `npm run dev -- --with-companions ~/my-app`. Garmin's
extension is always installed for syntax highlighting, and the window formats
and fixes Monkey C files on save unless you change that in its settings. To add
your own extensions to the window, list their IDs one per line in
`.dev-extensions`. Settings in `.dev-settings.json` are written to the window's
settings on every run, for example to run a local build of `rafiki`:

```json
{ "rafiki.path": "~/git/monkey-c-rs/target/release/rafiki" }
```

Both files are kept out of git.

The integration tests start VS Code with the extension and download the latest
`rafiki` release. Set `RAFIKI_PATH` to test a local build instead, like
`RAFIKI_PATH=../monkey-c-rs/target/release/rafiki npm run test:integration`.

## Releasing

Pushing a tag like `v0.1.0` that matches the version in `package.json` runs CI,
then publishes to the Visual Studio Marketplace and Open VSX and attaches the
`.vsix` to a GitHub release. Publishing uses trusted publishing, so no token is
stored in the repository. Set it up once:

1. **Visual Studio Marketplace**: in the publisher's [management page][manage],
   open **Trusted Publishing**, select **Create** and enter this repository and
   the workflow file `publish.yml`.
2. **Open VSX**: create the `ssawert` namespace and add a trusted publisher
   for this repository and `publish.yml` under your account settings.

[configuration]: https://bombsimon.github.io/monkey-c-rs/configuration/
[garmin]: https://marketplace.visualstudio.com/items?itemName=garmin.monkey-c
[manage]: https://marketplace.visualstudio.com/manage
[prettier-monkeyc]: https://marketplace.visualstudio.com/items?itemName=markw65.prettier-extension-monkeyc
[rafiki]: https://bombsimon.github.io/monkey-c-rs/
[releases]: https://github.com/bombsimon/monkey-c-rs/releases
