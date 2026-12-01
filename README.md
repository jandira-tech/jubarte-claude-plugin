<!--
SPDX-FileCopyrightText: 2026 Jandira Technologies, LLC

SPDX-License-Identifier: Apache-2.0
-->
# Jubarte for Claude

Read, edit, compare and redline Word documents from a conversation with Claude.
Jubarte is a Word-faithful `.docx` engine: every edit comes back as a clean
copy plus a tracked-changes redline that opens in Microsoft Word, and two
versions of a contract compare into one redline.

## Use it

When you install the plugin, Claude asks for one document folder. Ask Claude
to read a contract in it, change a clause, compare two drafts, accept or
reject tracked changes, list comments, check a file Word refuses to open, or
render a document to PDF. Claude writes new files beside the originals and
never replaces a file unless you ask.

Tools: `docx_list`, `docx_text`, `docx_edit`, `docx_compare`, `docx_changes`,
`docx_accept`, `docx_reject`, `docx_comments`, `docx_validate`,
`docx_inspect`, `docx_render` and `docx_capabilities`.

## Data

Everything runs on your computer: the server uses the open-source
[jubarte-wasm](https://www.npmjs.com/package/jubarte-wasm) engine (version
0.21.0, pinned in `package-lock.json`) and reads and writes only inside the
folder you chose. It sends nothing over the network and stores nothing else.

Source and the native command-line tool:
[jandira-tech/jubarte](https://github.com/jandira-tech/jubarte). Apache-2.0,
Jandira Technologies, LLC.

## Development

Dependencies are managed with Yarn 4 (`corepack yarn install`; `yarn.lock`).
Claude Code installs a plugin's dependencies only from an npm lockfile, so
`package-lock.json` is generated from the same pins (`npm install
--package-lock-only` in a copy without `yarn.lock`), and both lockfiles
resolve the same versions.
