# DjongJS for VS Code

The DjongJS extension adds editor diagnostics, commands, and snippets for
DjongJS applications.

## Features

- Warn on plaintext `http+sql://` database URIs.
- Error on `enableMcp()` without explicit authentication configuration.
- Run `djong doctor` automatically for the configured app entry file.
- Commands for doctor, routes, tests, and TypeScript code generation.
- Snippets for apps, RPC actions, and compatibility-aware plugins.

## Configuration

- `djongjs.entryFile` — app entry file; defaults to `app.js`.
- `djongjs.diagnostics.enabled` — enable source diagnostics; defaults to `true`.

## Development

Open `editors/vscode` in VS Code and press `F5` to launch an Extension Development
Host. No Node package dependencies are required.
