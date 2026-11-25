import assert from "node:assert/strict";
import { copyFileSync, cpSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { REPO_ROOT } from "./support/legacy-task-fixture.mjs";

function copyEntryRepo(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), "harness-entry-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const dir of ["docs", ".agents", ".claude", "runtime"]) cpSync(path.join(REPO_ROOT, dir), path.join(root, dir), { recursive: true });
  for (const file of ["AGENTS.md", "CLAUDE.md", "README.md"]) copyFileSync(path.join(REPO_ROOT, file), path.join(root, file));
  return root;
}

test("entry instructions stay within the forwarded-text budget and are self-contained", () => {
  const agents = readFileSync(path.join(REPO_ROOT, "AGENTS.md"));
  const claude = readFileSync(path.join(REPO_ROOT, "CLAUDE.md"), "utf8");
  assert.ok(agents.length <= 12288);
  assert.ok(Buffer.byteLength(claude) <= 8192);
  assert.ok(agents.length + Buffer.byteLength(claude) < 32768);
  assert.match(claude, /^@AGENTS\.md$/m);
  assert.match(claude, /## Core Rules/);
  assert.equal(readFileSync(path.join(REPO_ROOT, "docs/_templates/claude.md"), "utf8"), claude, "the installed CLAUDE.md template matches the distribution entry");
});

test("validate-codex-readiness rejects oversized entry instructions", (t) => {
  const root = copyEntryRepo(t);
  writeFileSync(path.join(root, "CLAUDE.md"), `${readFileSync(path.join(root, "CLAUDE.md"), "utf8")}\n${"padding ".repeat(1200)}\n`);
  const result = spawnSync(path.join(root, "docs/bin/validate-codex-readiness.sh"), [], { cwd: root, encoding: "utf8" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /CLAUDE.md is \d+ bytes, above 8192/);
});

test("validate-codex-readiness rejects a minimal profile without AGENTS.md", (t) => {
  const root = copyEntryRepo(t);
  const packets = path.join(root, "docs/_indexes/context-packets.yaml");
  writeFileSync(packets, readFileSync(packets, "utf8").replace(/(  closeout_owner:\n    always:\n)      - AGENTS.md\n/, "$1"));
  const result = spawnSync(path.join(root, "docs/bin/validate-codex-readiness.sh"), [], { cwd: root, encoding: "utf8" });
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /minimal profile closeout_owner must always include AGENTS.md/);
});
