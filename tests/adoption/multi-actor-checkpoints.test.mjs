import assert from "node:assert/strict";
import { mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { activateWithCheckpoint, legacyTaskFixture, sha256 } from "./support/legacy-task-fixture.mjs";

function fence(text) {
  return sha256(text.split("\n").filter((line) => !/^(loop_state:|- Loop State:)/.test(line)).join("\n"));
}

function perAssignmentTask(fixture, loopState) {
  const task = readFileSync(fixture.taskPath, "utf8")
    .replace(/^status: draft$/m, "status: active")
    .replace(/^- Status: draft$/m, "- Status: active")
    .replace(/^domain_contract: v2\n/m, "")
    .replace(/^- Domain Contract: v2\n/m, "")
    .replace(/^checkpoint_layout: single$/m, "checkpoint_layout: per-assignment")
    .replace(/^- Checkpoint Layout: single$/m, "- Checkpoint Layout: per-assignment")
    .replace(/^checkpoint_ref:$/m, "checkpoint_ref: docs/checkpoints/T9001/")
    .replace(/^loop_state: .*$/m, `loop_state: ${loopState}`)
    .replace(/^- Loop State: .*$/m, `- Loop State: ${loopState}`);
  writeFileSync(fixture.taskPath, task);
  return task;
}

function writeAssignment(fixture, task, { assignmentId, role, loopState, nextActor, attention = [] }) {
  let text = readFileSync(path.join(fixture.docs, "_templates", "execution-assignment-checkpoint.md"), "utf8")
    .replaceAll("{{TASK_ID}}", "T9001")
    .replaceAll("{{ASSIGNMENT_ID}}", assignmentId)
    .replaceAll("{{ACTOR_ROLE}}", role)
    .replaceAll("{{ATTEMPT_SEQ}}", "1")
    .replaceAll("{{CHECKPOINT_SEQ}}", "1")
    .replaceAll("{{SOURCE_HASH}}", fence(task))
    .replaceAll("{{TIMESTAMP}}", "2026-11-26T00:00:00Z")
    .replace(/^loop_state: ready$/m, `loop_state: ${loopState}`)
    .replace(/^next_actor: .*$/m, `next_actor: "${nextActor}"`);
  if (attention.length) text = text.replace(/^attention: \[\]$/m, `attention:\n${attention.map((ref) => `  - ${ref}`).join("\n")}`);
  const target = path.join(fixture.docs, "checkpoints", "T9001", `${assignmentId}.md`);
  mkdirSync(path.dirname(target), { recursive: true });
  writeFileSync(target, text);
  return target;
}

test("parallel assignments keep separate checkpoints and a derived task state", (t) => {
  const fixture = legacyTaskFixture(t, { prefix: "harness-multi-actor-" });
  const task = perAssignmentTask(fixture, "needs_review");
  writeAssignment(fixture, task, { assignmentId: "api", role: "integration", loopState: "running", nextActor: "role:integration" });
  writeAssignment(fixture, task, {
    assignmentId: "domain-review", role: "ai-domain-expert", loopState: "needs_review", nextActor: "role:ai-domain-expert",
    attention: ["docs/checkpoints/T9001/domain-review.md"],
  });
  const accepted = fixture.run("validate-execution-loop.sh", ["--all"]);
  assert.equal(accepted.status, 0, accepted.stderr);

  // A wrong aggregate is rejected, but assignment fences stay valid because
  // they exclude the loop_state mirror.
  perAssignmentTask(fixture, "running");
  const wrong = fixture.run("validate-execution-loop.sh", ["--all"]);
  assert.notEqual(wrong.status, 0);
  assert.match(wrong.stderr, /must equal the derived per-assignment aggregate 'needs_review'/);
  assert.doesNotMatch(wrong.stderr, /source_hash/);

  // Changing the task contract still invalidates every assignment fence.
  writeFileSync(fixture.taskPath, readFileSync(fixture.taskPath, "utf8").replace("- 이 task가 포함하는 작업", "- 범위가 바뀐 작업").replace(/^loop_state: running$/m, "loop_state: needs_review").replace(/^- Loop State: running$/m, "- Loop State: needs_review"));
  const stale = fixture.run("validate-execution-loop.sh", ["--all"]);
  assert.notEqual(stale.status, 0);
  assert.match(stale.stderr, /source_hash does not match linked task bytes/);
});

test("per-assignment checkpoints must match their task layout, path, and identity", (t) => {
  const fixture = legacyTaskFixture(t, { prefix: "harness-multi-actor-bad-" });
  const task = perAssignmentTask(fixture, "running");
  const file = writeAssignment(fixture, task, { assignmentId: "api", role: "integration", loopState: "running", nextActor: "agent" });
  writeFileSync(file, readFileSync(file, "utf8").replace("assignment_id: \"api\"", "assignment_id: \"other\""));
  const misnamed = fixture.run("validate-execution-loop.sh", ["--all"]);
  assert.notEqual(misnamed.status, 0);
  assert.match(misnamed.stderr, /file name must equal assignment_id/);

  writeFileSync(file, readFileSync(file, "utf8").replace("assignment_id: \"other\"", "assignment_id: \"api\"").replace("checkpoint_layout: per-assignment\n", ""));
  const single = fixture.run("validate-execution-loop.sh", ["--all"]);
  assert.notEqual(single.status, 0);
  assert.match(single.stderr, /must declare checkpoint_layout: per-assignment/);
});

test("single-layout checkpoints accept role next actors and keep v1 behavior", (t) => {
  const fixture = legacyTaskFixture(t, { prefix: "harness-role-actor-" });
  activateWithCheckpoint(fixture, { mutateCheckpoint: (text) => text.replace(/^next_actor: agent$/m, "next_actor: role:db-engineer") });
  const accepted = fixture.run("validate-execution-loop.sh", ["--all"]);
  assert.equal(accepted.status, 0, accepted.stderr);

  const checkpointPath = path.join(fixture.docs, "checkpoints", "T9001-execution.md");
  writeFileSync(checkpointPath, readFileSync(checkpointPath, "utf8").replace("next_actor: role:db-engineer", "next_actor: role:Bad Role"));
  const refused = fixture.run("validate-execution-loop.sh", ["--all"]);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /unsupported next_actor/);
});
