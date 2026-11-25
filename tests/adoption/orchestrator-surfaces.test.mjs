import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import test from "node:test";
import { activateWithCheckpoint, legacyTaskFixture } from "./support/legacy-task-fixture.mjs";

const LAB_PROFILE = `orchestrator:
  enabled: true
  system: lab
  surface_owners:
    progress_state: orchestrator
    wbs_progress: orchestrator
    decision_log: orchestrator
    current_status: orchestrator
`;

function replaceWbs(task, replacement) {
  return task.replace(/(## WBS\n\n)[\s\S]*?(\n## Overall Progress)/, `$1${replacement}\n$2`);
}

test("standalone installs keep WBS and decision log harness-owned", (t) => {
  const fixture = legacyTaskFixture(t);
  assert.equal(fixture.run("validate-closeout.sh", [fixture.taskPath]).status, 0);

  writeFileSync(fixture.taskPath, replaceWbs(fixture.task, "- Orchestrator Ref: lab:milestones/42"));
  const refused = fixture.run("validate-closeout.sh", [fixture.taskPath]);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /## WBS is harness-owned \(wbs_progress\)/);

  writeFileSync(fixture.taskPath, fixture.task
    .replace(/^orchestrator_task_id:$/m, "orchestrator_task_id: lab:TASK-1")
    .replace(/^- Orchestrator Task ID:$/m, "- Orchestrator Task ID: lab:TASK-1"));
  const noSystem = fixture.run("validate-closeout.sh", [fixture.taskPath]);
  assert.notEqual(noSystem.status, 0);
  assert.match(noSystem.stderr, /orchestrator_task_id requires orchestrator.enabled/);
});

test("orchestrator-owned surfaces may be replaced by references, never duplicated", (t) => {
  const fixture = legacyTaskFixture(t, { profile: LAB_PROFILE });
  const referenced = replaceWbs(fixture.task, "- Orchestrator Ref: lab:milestones/42")
    .replace(/(## Attention And Decision Log\n\n)[\s\S]*?(\n## Completion Criteria)/, "$1- Orchestrator Ref: lab:decisions/T9001\n$2")
    .replace(/^orchestrator_task_id:$/m, "orchestrator_task_id: lab:TASK-1")
    .replace(/^- Orchestrator Task ID:$/m, "- Orchestrator Task ID: lab:TASK-1")
    .replace(/^issue_key:$/m, "issue_key: PROJ-17")
    .replace(/^- Issue Key:$/m, "- Issue Key: PROJ-17")
    .replace(/^current_focus:$/m, "current_focus: orchestrator-ref:lab:status/T9001");
  writeFileSync(fixture.taskPath, referenced);
  const accepted = fixture.run("validate-closeout.sh", [fixture.taskPath]);
  assert.equal(accepted.status, 0, accepted.stderr);

  writeFileSync(fixture.taskPath, referenced.replace("- Orchestrator Ref: lab:milestones/42", "- Orchestrator Ref: lab:milestones/42\n\n| ID | Work Item | Status | Progress | Notes |\n| --- | --- | --- | --- | --- |\n| W1 | Duplicate | Todo | 0% | |"));
  const duplicated = fixture.run("validate-closeout.sh", [fixture.taskPath]);
  assert.notEqual(duplicated.status, 0);
  assert.match(duplicated.stderr, /WBS duplicates an orchestrator-owned ledger/);

  writeFileSync(fixture.taskPath, referenced.replace("lab:milestones/42", "other:milestones/42"));
  const foreign = fixture.run("validate-closeout.sh", [fixture.taskPath]);
  assert.notEqual(foreign.status, 0);
  assert.match(foreign.stderr, /must use configured orchestrator system lab/);

  writeFileSync(fixture.taskPath, referenced.replace("- Issue Key: PROJ-17", "- Issue Key: PROJ-18"));
  const mirror = fixture.run("validate-closeout.sh", [fixture.taskPath]);
  assert.notEqual(mirror.status, 0);
  assert.match(mirror.stderr, /issue_key does not match visible metadata/);

  writeFileSync(fixture.taskPath, referenced.replace(/(## Goal Inventory\n)/, "$1\n- Orchestrator Ref: lab:goals/1\n"));
  const goal = fixture.run("validate-closeout.sh", [fixture.taskPath]);
  assert.notEqual(goal.status, 0);
  assert.match(goal.stderr, /not allowed in harness-owned section ## Goal Inventory/);
});

test("checkpoint progress fields accept orchestrator references only when delegated", (t) => {
  const delegated = legacyTaskFixture(t, { profile: LAB_PROFILE });
  activateWithCheckpoint(delegated, {
    mutateCheckpoint: (text) => text
      .replace(/^current_hypothesis: .*$/m, "current_hypothesis: orchestrator-ref:lab:status/T9001")
      .replace(/^next_action: .*$/m, "next_action: orchestrator-ref:lab:next/T9001"),
  });
  const accepted = delegated.run("validate-execution-loop.sh", ["--all"]);
  assert.equal(accepted.status, 0, accepted.stderr);

  const checkpointPath = `${delegated.root}/docs/checkpoints/T9001-execution.md`;
  const checkpoint = readFileSync(checkpointPath, "utf8");
  writeFileSync(checkpointPath, checkpoint.replace(/^resume_when: .*$/m, "resume_when: orchestrator-ref:lab:resume/T9001"));
  const resume = delegated.run("validate-execution-loop.sh", ["--all"]);
  assert.notEqual(resume.status, 0);
  assert.match(resume.stderr, /resume_when in .* uses an orchestrator-ref but resume_condition is always harness-owned/);

  const standalone = legacyTaskFixture(t);
  activateWithCheckpoint(standalone, {
    mutateCheckpoint: (text) => text.replace(/^last_action: .*$/m, "last_action: orchestrator-ref:lab:status/T9001"),
  });
  const refused = standalone.run("validate-execution-loop.sh", ["--all"]);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /progress_state is harness-owned/);
});
