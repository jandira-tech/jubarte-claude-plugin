#!/usr/bin/env node
// SPDX-FileCopyrightText: 2026 Jandira Technologies, LLC
// SPDX-License-Identifier: Apache-2.0
//
// Jubarte's MCP server for Claude, on the jubarte-wasm engine from npm.
// Every path is resolved under --root; outputs never replace a file unless
// overwrite is true.
import { createRequire } from "node:module";
import { readFile, writeFile, mkdir, realpath, stat, readdir } from "node:fs/promises";
import path from "node:path";
import { McpServer } from "@modelcontextprotocol/sdk/server/mcp.js";
import { StdioServerTransport } from "@modelcontextprotocol/sdk/server/stdio.js";
import { z } from "zod";

const require = createRequire(import.meta.url);
const jubarte = require("jubarte-wasm");
const { version } = require("jubarte-wasm/package.json");

function rootArg(argv) {
  const i = argv.indexOf("--root");
  return path.resolve(i >= 0 && argv[i + 1] ? argv[i + 1] : process.cwd());
}
const ROOT = await realpath(rootArg(process.argv.slice(2)));

// A path inside the root: relative ones resolve against it; symlinks are
// followed for paths that exist, so none can lead outside.
async function inside(p) {
  const full = path.resolve(ROOT, p);
  let real = full;
  try {
    real = await realpath(full);
  } catch {
    real = path.join(await realpath(path.dirname(full)).catch(() => path.dirname(full)), path.basename(full));
  }
  const rel = path.relative(ROOT, real);
  if (rel.startsWith("..") || path.isAbsolute(rel)) throw new Error(`OUTSIDE_ROOT: ${p} is not under ${ROOT}`);
  return real;
}
const read = async (p) => new Uint8Array(await readFile(await inside(p)));
async function write(p, bytes, overwrite) {
  const dest = await inside(p);
  if (!overwrite && (await stat(dest).catch(() => null))) throw new Error(`EXISTS: ${p} exists; pass overwrite: true to replace it`);
  await mkdir(path.dirname(dest), { recursive: true });
  await writeFile(dest, bytes);
  return path.relative(ROOT, dest);
}
const text = (t) => ({ content: [{ type: "text", text: typeof t === "string" ? t : JSON.stringify(t, null, 2) }] });
function tool(fn) {
  return async (args) => {
    try {
      return await fn(args);
    } catch (e) {
      return { isError: true, content: [{ type: "text", text: String(e?.message ?? e) }] };
    }
  };
}
const stem = (p) => path.basename(p).replace(/\.docx$/i, "");
const filter = ({ ids, authors, kinds }) =>
  JSON.stringify(Object.fromEntries(Object.entries({ ids, authors, kinds }).filter(([, v]) => v !== undefined)));

const server = new McpServer(
  { name: "jubarte", version },
  {
    instructions:
      "jubarte reads and edits Word .docx files under the server root. Read first: docx_text gives the agent view: Markdown with a <!-- pN --> id line before each paragraph, revisions and comments with their ids. Edit with docx_edit: a JSON plan of exact, anchored operations; it writes a clean copy and a Word redline and refuses the whole plan if any anchor fails. docx_compare turns two documents into a tracked-changes redline; docx_accept and docx_reject resolve tracked changes; docx_render writes a PDF. Every path is relative to the root; outputs never replace existing files unless overwrite is true.",
  },
);

const ro = { readOnlyHint: true, destructiveHint: false, openWorldHint: false };
const rw = { readOnlyHint: false, destructiveHint: false, openWorldHint: false };

server.registerTool("docx_list", { description: "List the .docx files under the root (at most 200).", inputSchema: {}, annotations: ro },
  tool(async () => {
    const found = [];
    const queue = [ROOT];
    while (queue.length && found.length < 200) {
      const dir = queue.shift();
      for (const e of await readdir(dir, { withFileTypes: true }).catch(() => [])) {
        if (e.name.startsWith(".") || e.name === "node_modules") continue;
        const full = path.join(dir, e.name);
        if (e.isDirectory()) queue.push(full);
        else if (/\.docx$/i.test(e.name) && !e.name.startsWith("~$")) found.push(path.relative(ROOT, full));
      }
    }
    return text(found.length ? found.join("\n") : "no .docx files under the root");
  }));

server.registerTool("docx_text", {
  description: "Read a .docx as the agent view: Markdown with a <!-- pN --> id line before each paragraph, tracked changes and comments with their ids. Read before editing.",
  inputSchema: {
    path: z.string().describe("the .docx, relative to the root"),
    paragraphs: z.string().optional().describe('only these blocks, e.g. "p3,p10-p20,t0"'),
    changed: z.boolean().optional().describe("only the blocks with tracked changes or comments"),
    track_changes: z.enum(["all", "accept", "reject"]).optional().describe("show changes (all, default) or the text as if accepted or rejected"),
  },
  annotations: ro,
}, tool(async ({ path: p, paragraphs, changed, track_changes }) => {
  const opts = { source: p, pageMarkers: false, ...(paragraphs && { paragraphs }), ...(changed && { changed }), ...(track_changes && { trackChanges: track_changes }) };
  return text(JSON.parse(jubarte.readView(await read(p), JSON.stringify(opts))).markdown);
}));

server.registerTool("docx_edit", {
  description: "Apply a JSON edit plan (operations anchored on the paragraph ids docx_text prints) and write a clean copy and a Word redline. The whole plan is refused if any anchor fails. docx_capabilities lists the operation kinds.",
  inputSchema: {
    path: z.string().describe("the .docx to edit, relative to the root"),
    plan: z.union([z.string(), z.record(z.string(), z.unknown())]).describe('the edit plan: {"schema_version": 1, "author": "...", "operations": [{"kind": "replace", "paragraph": "p1", "find": "old", "replacement": "new"}]}'),
    out_dir: z.string().optional().describe("folder for the outputs (default: beside the input)"),
    dry_run: z.boolean().optional().describe("resolve every operation without writing"),
    overwrite: z.boolean().optional(),
  },
  annotations: rw,
}, tool(async ({ path: p, plan, out_dir, dry_run, overwrite }) => {
  const planJson = typeof plan === "string" ? plan : JSON.stringify(plan);
  const bad = jubarte.planError(planJson);
  if (bad) throw new Error(bad);
  const docx = await read(p);
  const out = dry_run ? jubarte.previewEditPlan(docx, planJson) : jubarte.applyEditPlan(docx, planJson, path.basename(p));
  if (!out.ok || dry_run) return { isError: !out.ok, ...text(out.json) };
  const dir = out_dir ?? path.dirname(p);
  const clean = await write(path.join(dir, `${stem(p)}.edited.docx`), out.clean, overwrite);
  const redline = await write(path.join(dir, `${stem(p)}.redline.docx`), out.redline, overwrite);
  return text({ clean, redline, report: JSON.parse(out.json) });
}));

server.registerTool("docx_compare", {
  description: "Compare two .docx files into a Word redline: the modified document with every difference as a tracked change.",
  inputSchema: {
    original: z.string(), modified: z.string(),
    output: z.string().optional().describe("the redline .docx (default: <original>.vs.<modified>.redline.docx beside the original)"),
    author: z.string().optional().describe('the author of the tracked changes (default "jubarte")'),
    overwrite: z.boolean().optional(),
  },
  annotations: rw,
}, tool(async ({ original, modified, output, author, overwrite }) => {
  const redline = jubarte.compareDocuments(await read(original), await read(modified), author ?? "jubarte");
  const dest = output ?? path.join(path.dirname(original), `${stem(original)}.vs.${stem(modified)}.redline.docx`);
  const written = await write(dest, redline, overwrite);
  return text({ redline: written, changes: jubarte.changesText(redline) });
}));

server.registerTool("docx_changes", {
  description: "List the tracked changes of a .docx with their ids, kinds, authors and text.",
  inputSchema: { path: z.string(), authors: z.array(z.string()).optional() },
  annotations: ro,
}, tool(async ({ path: p, authors }) => text(jubarte.changesText(await read(p), authors ?? null))));

for (const [name, fn, verb] of [["docx_accept", "acceptChanges", "Accept"], ["docx_reject", "rejectChanges", "Reject"]]) {
  server.registerTool(name, {
    description: `${verb} tracked changes, selected by id, author or kind (none given: every change), and write the result; the rest stay tracked.`,
    inputSchema: {
      path: z.string(), output: z.string().describe("the result .docx"),
      ids: z.array(z.string()).optional(), authors: z.array(z.string()).optional(), kinds: z.array(z.string()).optional(),
      overwrite: z.boolean().optional(),
    },
    annotations: rw,
  }, tool(async ({ path: p, output, overwrite, ...sel }) => {
    const result = jubarte[fn](await read(p), filter(sel));
    return text({ output: await write(output, result, overwrite), remaining: jubarte.changesText(result) });
  }));
}

server.registerTool("docx_comments", {
  description: "List the comments of a .docx with their ids, authors, anchors and replies.",
  inputSchema: { path: z.string(), author: z.string().optional() },
  annotations: ro,
}, tool(async ({ path: p, author }) => text(jubarte.commentsText(await read(p), author ?? null, null))));

server.registerTool("docx_validate", {
  description: "Check a .docx for what makes Word refuse or repair it; [] is a pass.",
  inputSchema: { path: z.string() },
  annotations: ro,
}, tool(async ({ path: p }) => text(jubarte.validateDocument(await read(p)))));

server.registerTool("docx_inspect", {
  description: "The structure of a .docx as JSON: paragraph ids, styles, tables, tracked changes, comments and limitations.",
  inputSchema: { path: z.string() },
  annotations: ro,
}, tool(async ({ path: p }) => text(jubarte.inspectDocument(await read(p)))));

server.registerTool("docx_render", {
  description: "Render a .docx to PDF with its embedded fonts, tracked changes drawn as marks (conventional) or as Word draws them (word).",
  inputSchema: {
    path: z.string(), output: z.string().optional().describe("the PDF (default: <name>.pdf beside the input)"),
    revisions: z.enum(["conventional", "word"]).optional(),
    changed_only: z.boolean().optional().describe("only the pages a change or comment touches"),
    overwrite: z.boolean().optional(),
  },
  annotations: rw,
}, tool(async ({ path: p, output, revisions, changed_only, overwrite }) => {
  const pdf = jubarte.docxToPdf(await read(p), true, revisions ?? null, null, null, changed_only ?? null);
  const dest = output ?? path.join(path.dirname(p), `${stem(p)}.pdf`);
  return text({ pdf: await write(dest, pdf, overwrite), pages: jubarte.pdfPageCount(pdf) });
}));

server.registerTool("docx_capabilities", {
  description: "What this engine build supports: operations, edit operation kinds and input limits.",
  inputSchema: {}, annotations: ro,
}, tool(async () => text(jubarte.capabilitiesText())));

await server.connect(new StdioServerTransport());
