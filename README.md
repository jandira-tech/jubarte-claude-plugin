<!--
SPDX-FileCopyrightText: 2026 Jandira Technologies, LLC

SPDX-License-Identifier: Apache-2.0
-->
# jubarte-claude-plugin

The Jubarte plugin for Claude lives in [`plugin/`](plugin/): an MCP server
for Word documents on the published
[jubarte-wasm](https://www.npmjs.com/package/jubarte-wasm) engine. That
folder is what Anthropic's directory and Claude Code install; its README is
the listing.

## Development

The repository is a Yarn 4 workspace (`corepack yarn install`; `yarn.lock`
and `.yarnrc.yml` stay here, outside the plugin folder, as the directory
requires). Claude Code installs a plugin's dependencies only from an npm
lockfile, so `plugin/package-lock.json` is generated from the same pins
(`npm install --package-lock-only` in a copy of `plugin/package.json`), and
both lockfiles resolve the same versions.

Test locally: `yarn test`, then `claude --plugin-dir ./plugin` and `claude plugin validate ./plugin`.
`yarn test` checks that both lockfiles resolve a patched `hono` and that
`node plugin/server.mjs` answers an MCP `initialize` request.

Engine source: [jandira-tech/jubarte](https://github.com/jandira-tech/jubarte). Apache-2.0.
