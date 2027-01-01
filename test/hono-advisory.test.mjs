// SPDX-FileCopyrightText: 2026 Jandira Technologies, LLC
// SPDX-License-Identifier: Apache-2.0
import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readFile } from "node:fs/promises";
import path from "node:path";
import { describe, it } from "node:test";
import { fileURLToPath } from "node:url";

const ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..");
const PATCHED = "4.13.26";

function parseSemver(version) {
  const match = String(version).match(/^(\d+)\.(\d+)\.(\d+)/);
  assert.ok(match, `not a semver: ${version}`);
  return match.slice(1).map(Number);
}

function gte(actual, minimum) {
  const a = parseSemver(actual);
  const b = parseSemver(minimum);
  for (let i = 0; i < 3; i++) {
    if (a[i] > b[i]) return true;
    if (a[i] < b[i]) return false;
  }
  return true;
}

describe("hono GHSA-fchq-xxfc-3c5m", () => {
  it("pins a patched hono in plugin/package-lock.json", async () => {
    const lock = JSON.parse(await readFile(path.join(ROOT, "plugin/package-lock.json"), "utf8"));
    const version = lock.packages?.["node_modules/hono"]?.version;
    assert.ok(version, "plugin/package-lock.json is missing node_modules/hono");
    assert.ok(gte(version, PATCHED), `plugin lockfile hono ${version} is below ${PATCHED}`);
  });

  it("pins the same patched hono in yarn.lock", async () => {
    const yarnLock = await readFile(path.join(ROOT, "yarn.lock"), "utf8");
    const match = yarnLock.match(/"hono@npm:\^4\.11\.4":\n(?:  .*\n)*?  version: ([0-9.]+)/);
    assert.ok(match, "yarn.lock is missing hono@npm:^4.11.4");
    assert.ok(gte(match[1], PATCHED), `yarn.lock hono ${match[1]} is below ${PATCHED}`);

    const npmLock = JSON.parse(await readFile(path.join(ROOT, "plugin/package-lock.json"), "utf8"));
    assert.equal(match[1], npmLock.packages["node_modules/hono"].version);
  });

  it("installs a patched hono for the MCP SDK", async () => {
    const installed = JSON.parse(await readFile(path.join(ROOT, "node_modules/hono/package.json"), "utf8")).version;
    assert.ok(gte(installed, PATCHED), `installed hono ${installed} is below ${PATCHED}`);
  });

  it("reports no npm audit findings on the plugin lockfile", () => {
    const result = spawnSync("npm", ["audit", "--package-lock-only", "--prefix", "plugin", "--json"], {
      cwd: ROOT,
      encoding: "utf8",
    });
    assert.equal(result.error, undefined, result.error?.message);
    const report = JSON.parse(result.stdout || "{}");
    const vulns = report.metadata?.vulnerabilities ?? {};
    const total = typeof vulns.total === "number"
      ? vulns.total
      : ["info", "low", "moderate", "high", "critical"].reduce((sum, key) => sum + (vulns[key] ?? 0), 0);
    assert.equal(result.status, 0, result.stderr || result.stdout);
    assert.equal(total, 0, `npm audit found vulnerabilities: ${JSON.stringify(vulns)}`);
  });
});
