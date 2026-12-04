import assert from "node:assert/strict";
import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { garden } from "../../docs/lib/doc-garden.mjs";
import { REPO_ROOT } from "./support/legacy-task-fixture.mjs";

const NOW = Date.parse("2026-12-05T00:00:00Z");

function repo(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), "harness-garden-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  const write = (file, text) => {
    mkdirSync(path.dirname(path.join(root, file)), { recursive: true });
    writeFileSync(path.join(root, file), text);
  };
  return { root, write };
}

test("doc-garden reports stale documents, broken refs, and stalled work without editing", (t) => {
  const { root, write } = repo(t);
  write("docs/guide/fresh.md", "---\ntype: guide\nstatus: current\nupdated: 2026-11-30\n---\n\nSee `docs/guide/old.md` and [old](old.md).\n");
  write("docs/guide/old.md", "---\ntype: guide\nstatus: current\nupdated: 2025-01-01\n---\n\nSee `docs/guide/missing.md` and [gone](../gone.md). Example `docs/tasks/<TASK-ID>.md` is a pattern.\n");
  write("docs/guide/retired.md", "---\ntype: guide\nstatus: superseded\nupdated: 2024-01-01\n---\n");
  write("docs/tasks/T0001-x.md", "---\ntype: task\nstatus: active\nupdated: 2026-09-01\n---\n");
  write("docs/checkpoints/T0001-execution.md", "---\ntype: execution-checkpoint\nloop_state: running\nrecorded_at: \"2026-09-01T00:00:00Z\"\n---\n");
  write("docs/checkpoints/T0002-execution.md", "---\ntype: execution-checkpoint\nloop_state: succeeded\nrecorded_at: \"2026-01-01T00:00:00Z\"\n---\n");
  write("docs/_templates/task.md", "---\ntype: task\nstatus: active\nupdated: 2020-01-01\n---\n`docs/nope.md`\n");

  const report = garden({ root, now: NOW });
  const byKind = (kind) => report.findings.filter((finding) => finding.kind === kind).map(({ path: file, reference }) => reference ?? file);
  assert.deepEqual(byKind("stale"), ["docs/guide/old.md"]);
  assert.deepEqual(byKind("broken-ref").sort(), ["docs/gone.md", "docs/guide/missing.md"]);
  assert.deepEqual(byKind("stalled-work").sort(), ["docs/checkpoints/T0001-execution.md", "docs/tasks/T0001-x.md"]);
  assert.deepEqual(report.counts, { "broken-ref": 2, stale: 1, "stalled-work": 2 });
});

test("the CLI is report-only unless --strict is given", (t) => {
  const { root, write } = repo(t);
  write("docs/guide/old.md", "---\ntype: guide\nstatus: current\nupdated: 2020-01-01\n---\n");
  const cli = path.join(REPO_ROOT, "docs/bin/doc-garden");
  const relaxed = spawnSync(cli, ["--root", root, "--json"], { encoding: "utf8" });
  assert.equal(relaxed.status, 0, relaxed.stderr);
  assert.equal(JSON.parse(relaxed.stdout).kind, "document-harness.doc-garden-report");
  assert.equal(spawnSync(cli, ["--root", root, "--strict"], { encoding: "utf8" }).status, 1);
});
