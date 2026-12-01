---
name: word-documents
description: Read, edit, compare and redline Word .docx files. Use when the user mentions a Word document, a .docx, tracked changes, a redline, comparing two versions of a contract or letter, accepting or rejecting changes, comments, or turning a .docx into a PDF.
---

Work on Word documents with the jubarte tools. Paths are relative to the document folder the user chose.

1. Find the file with `docx_list` if the user didn't name it.
2. Read it with `docx_text` before changing anything. Each paragraph has a `<!-- pN -->` id; tracked changes and comments carry their ids too.
3. To change a document, call `docx_edit` with a plan whose operations anchor on those ids, for example `{"schema_version": 1, "author": "Claude", "operations": [{"kind": "replace", "paragraph": "p3", "find": "ten", "replacement": "twelve"}]}`. It writes a clean copy and a redline beside the file. If it refuses, read the error: one anchor failed and nothing was written. Use `dry_run: true` to check a large plan first, and `docx_capabilities` for every operation kind.
4. To redline two versions, call `docx_compare`; report the changes it lists.
5. To settle changes, call `docx_changes`, then `docx_accept` or `docx_reject` with the ids, authors or kinds the user picked.
6. Run `docx_validate` on what you wrote, and `docx_render` when the user wants a PDF (`revisions: "word"` draws changes as Word does).

Never overwrite the user's file: outputs get new names unless the user asks for `overwrite`. Tell the user the names of the files you wrote.
