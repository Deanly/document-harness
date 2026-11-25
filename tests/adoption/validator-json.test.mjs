import assert from "node:assert/strict";
import { spawnSync } from "node:child_process";
import { readdirSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { legacyTaskFixture, REPO_ROOT } from "./support/legacy-task-fixture.mjs";
import { summarize } from "../../docs/lib/validator-json.mjs";

const FAST_VALIDATORS = [
  ["validate-execution-loop.sh", ["--all"]],
  ["validate-closeout.sh", ["--all"]],
  ["validate-document-bridge.sh", ["--all"]],
  ["validate-external-approval.sh", ["--all"]],
  ["validate-domain-lineage.sh", ["--all"]],
  ["validate-domain-supervision.sh", ["--all"]],
];

test("every validator accepts --json", () => {
  const validators = readdirSync(path.join(REPO_ROOT, "docs/bin")).filter((name) => /^validate-.*\.sh$/.test(name));
  assert.ok(validators.length >= 11);
  for (const name of validators) {
    const source = spawnSync("grep", ["-c", "validator-json.mjs", path.join(REPO_ROOT, "docs/bin", name)], { encoding: "utf8" });
    assert.ok(Number(source.stdout.trim()) >= 1, `${name} must route --json through docs/lib/validator-json.mjs`);
  }
});

test("--json keeps exit codes and reports a passing run", () => {
  for (const [name, args] of FAST_VALIDATORS) {
    const human = spawnSync(path.join(REPO_ROOT, "docs/bin", name), args, { encoding: "utf8", cwd: REPO_ROOT });
    const machine = spawnSync(path.join(REPO_ROOT, "docs/bin", name), [...args, "--json"], { encoding: "utf8", cwd: REPO_ROOT });
    assert.equal(machine.status, human.status, `${name} exit code must not change`);
    const report = JSON.parse(machine.stdout);
    assert.equal(report.kind, "document-harness.validator-result");
    assert.equal(report.validator, name);
    assert.equal(report.status, human.status === 0 ? "passed" : "failed");
    assert.deepEqual(report.targets, args);
  }
});

test("--json reports failures with repository paths", (t) => {
  const fixture = legacyTaskFixture(t, { prefix: "harness-validator-json-" });
  writeFileSync(fixture.taskPath, fixture.task.replace("## Goal Verification", "## Goal Checks"));
  const human = fixture.run("validate-closeout.sh", [fixture.taskPath]);
  const machine = fixture.run("validate-closeout.sh", [fixture.taskPath, "--json"]);
  assert.notEqual(human.status, 0);
  assert.equal(machine.status, human.status);
  const report = JSON.parse(machine.stdout);
  assert.equal(report.status, "failed");
  assert.ok(report.failures.some(({ message, paths }) => /missing section: ## Goal Verification/.test(message)
    && paths.includes("docs/tasks/T9001-orchestrated-work.md")), JSON.stringify(report.failures));
});

test("the summarizer classifies errors, warnings, and silent failures", () => {
  const report = summarize({
    validator: "x.sh",
    targets: [],
    exitCode: 1,
    stdout: "Validated something.\n",
    stderr: "warning: advisory budget limit reached in docs/checkpoints/T0001-execution.md\n",
    repoRoot: "/repo",
  });
  assert.equal(report.status, "failed");
  assert.equal(report.warnings[0].paths[0], "docs/checkpoints/T0001-execution.md");
  assert.equal(report.failures.length, 1, "a non-zero exit without error lines still yields a failure entry");
});
