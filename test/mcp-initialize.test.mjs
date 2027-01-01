// SPDX-FileCopyrightText: 2026 Jandira Technologies, LLC
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { spawn } from "node:child_process";
import { mkdtemp, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const SERVER = path.join(ROOT, "plugin/server.mjs");

function readJsonLine(stream, timeoutMs) {
  return new Promise((resolve, reject) => {
    let buffer = "";
    const timer = setTimeout(() => {
      cleanup();
      reject(new Error(`timed out waiting for MCP response after ${timeoutMs}ms`));
    }, timeoutMs);

    const onData = (chunk) => {
      buffer += chunk;
      const newline = buffer.indexOf("\n");
      if (newline === -1) return;
      cleanup();
      const line = buffer.slice(0, newline).replace(/\r$/, "");
      try {
        resolve(JSON.parse(line));
      } catch (error) {
        reject(new Error(`invalid MCP JSON: ${line}\n${error}`));
      }
    };
    const onError = (error) => {
      cleanup();
      reject(error);
    };
    const cleanup = () => {
      clearTimeout(timer);
      stream.off("data", onData);
      stream.off("error", onError);
    };

    stream.on("data", onData);
    stream.on("error", onError);
  });
}

describe("MCP server", () => {
  it("answers an initialize request", async () => {
    const docRoot = await mkdtemp(path.join(tmpdir(), "jubarte-mcp-"));
    const child = spawn(process.execPath, [SERVER, "--root", docRoot], {
      cwd: ROOT,
      stdio: ["pipe", "pipe", "pipe"],
    });

    let stderr = "";
    child.stderr.setEncoding("utf8");
    child.stderr.on("data", (chunk) => {
      stderr += chunk;
    });

    try {
      const pending = readJsonLine(child.stdout, 10_000);
      child.stdin.write(
        `${JSON.stringify({
          jsonrpc: "2.0",
          id: 1,
          method: "initialize",
          params: {
            protocolVersion: "2024-11-05",
            capabilities: {},
            clientInfo: { name: "jubarte-claude-plugin-test", version: "0.0.1" },
          },
        })}\n`,
      );

      const response = await pending;
      assert.equal(response.jsonrpc, "2.0");
      assert.equal(response.id, 1);
      assert.equal(response.error, undefined, JSON.stringify(response.error));
      assert.equal(response.result?.serverInfo?.name, "jubarte");
      assert.ok(response.result?.protocolVersion, "initialize result is missing protocolVersion");
      assert.ok(response.result?.capabilities?.tools, "initialize result is missing tools capability");
    } catch (error) {
      error.message = `${error.message}${stderr ? `\nserver stderr:\n${stderr}` : ""}`;
      throw error;
    } finally {
      child.kill("SIGTERM");
      await rm(docRoot, { recursive: true, force: true });
    }
  });
});
