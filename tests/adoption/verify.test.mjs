import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { existsSync, mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { CHECKS, readTier, selectChecks } from "../../docs/lib/verify.mjs";
import { REPO_ROOT } from "./support/legacy-task-fixture.mjs";

const ids = (files) => selectChecks({ root: REPO_ROOT, mode: "changed", files }).map(({ id }) => id);

test("every check maps to a distributed validator and carries a fix hint", () => {
  for (const check of CHECKS) {
    assert.equal(existsSync(path.join(REPO_ROOT, "docs/bin", check.script)), true, check.script);
    assert.ok(check.fix.length > 20, `${check.id} explains how to fix a failure`);
    assert.ok(check.runsWhen.length > 0);
  }
  assert.equal(new Set(CHECKS.map(({ id }) => id)).size, CHECKS.length);
});

test("changed files select only the checks they need", () => {
  assert.deepEqual(ids([]), []);
  assert.deepEqual(ids(["src/app.ts", "package.json"]), []);
  assert.deepEqual(ids(["docs/reports/R0001-note.md"]), ["doc-metadata"]);
  const delivery = ids(["docs/tasks/T0001-x.md", "docs/checkpoints/T0001-execution.md"]);
  for (const id of ["doc-metadata", "execution-loop", "closeout", "domain-lineage", "domain-supervision", "document-bridge"]) assert.ok(delivery.includes(id), id);
  assert.equal(delivery.includes("codex-readiness"), false);
  assert.ok(ids(["docs/design/context-map.md"]).includes("domain-design"));
  assert.ok(ids(["AGENTS.md"]).includes("codex-readiness"));
  assert.equal(selectChecks({ root: REPO_ROOT, mode: "all", files: null }).length, CHECKS.length);
});

test("verify --changed passes fast on a repository with no harness change and reports JSON", (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), "harness-verify-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  execFileSync("git", ["init", "-q"], { cwd: root });
  mkdirSync(path.join(root, "src"));
  writeFileSync(path.join(root, "src/app.txt"), "x\n");
  const cli = path.join(REPO_ROOT, "docs/bin/verify");
  const result = spawnSync(cli, ["--changed", "--json", "--root", root], { encoding: "utf8" });
  assert.equal(result.status, 0, result.stderr);
  const report = JSON.parse(result.stdout);
  assert.equal(report.kind, "document-harness.verify-result");
  assert.equal(report.status, "passed");
  assert.deepEqual(report.changedFiles, ["src/app.txt"]);
  assert.deepEqual(report.checks, []);
  assert.equal(report.minimumTier, "light");
});

test("the process tier is read from the human-owned profile", (t) => {
  const root = mkdtempSync(path.join(os.tmpdir(), "harness-tier-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  assert.equal(readTier(root), "light");
  writeFileSync(path.join(root, "document-harness.yaml"), "schema_version: 1\nprocess:\n  minimum_tier: governed\n");
  assert.equal(readTier(root), "governed");
  // An invalid profile fails closed to the strictest tier.
  writeFileSync(path.join(root, "document-harness.yaml"), "schema_version: 1\nprocess:\n  minimum_tier: none\n");
  assert.equal(readTier(root), "governed");
});
