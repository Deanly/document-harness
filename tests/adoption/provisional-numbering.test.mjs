import assert from "node:assert/strict";
import { copyFileSync, existsSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { activateWithCheckpoint, legacyTaskFixture } from "./support/legacy-task-fixture.mjs";

const PROVISIONAL_PROFILE = `orchestrator:
  enabled: true
  system: lab
  numbering:
    mode: provisional
`;

function issue(fixture, slug) {
  const result = fixture.run("issue-doc-bridge.sh", ["provisional", "--", "task", slug, "P9001"]);
  assert.equal(result.status, 0, result.stderr);
  const id = result.stdout.match(/^provisional_id=(TMP-T-[0-9a-f]{8})$/m)[1];
  const relative = result.stdout.match(/^document_path=(.+)$/m)[1];
  return { id, relative, absolute: path.join(fixture.root, relative) };
}

test("serial-main installs refuse provisional issuance and stray provisional documents", (t) => {
  const fixture = legacyTaskFixture(t, { prefix: "harness-provisional-off-" });
  const refused = fixture.run("issue-doc-bridge.sh", ["provisional", "--", "task", "draft", "P9001"]);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /requires orchestrator.enabled with orchestrator.numbering.mode: provisional/);

  const direct = fixture.run("new-doc.sh", ["task", "unbridged", "P9001"]);
  assert.notEqual(direct.status, 0);
  assert.match(direct.stderr, /must be issued through docs\/bin\/issue-doc-bridge.sh/);
});

test("provisional issuance finalizes numbers, rewrites references, and rebinds checkpoints", (t) => {
  const fixture = legacyTaskFixture(t, { profile: PROVISIONAL_PROFILE, prefix: "harness-provisional-" });
  const first = issue(fixture, "first-parallel-work");
  const second = issue(fixture, "second-parallel-work");
  assert.match(first.relative, /^docs\/provisional\/tasks\/TMP-T-[0-9a-f]{8}-first-parallel-work\.md$/);
  assert.notEqual(first.id, second.id);
  assert.match(readFileSync(first.absolute, "utf8"), new RegExp(`^doc_id: ${first.id}$`, "m"));

  // Another document and a checkpoint may already use the temporary ID.
  writeFileSync(fixture.taskPath, readFileSync(fixture.taskPath, "utf8").replace("- 관련 프로젝트 문서", `- 관련 프로젝트 문서\n- Follow-up: ${second.id}`));
  activateWithCheckpoint(fixture, { taskId: first.id, taskPath: first.absolute });
  assert.equal(fixture.run("validate-execution-loop.sh", ["--all"]).status, 0);

  const bridge = fixture.run("validate-document-bridge.sh", ["--all"]);
  assert.equal(bridge.status, 0, bridge.stderr);
  const gate = fixture.run("validate-document-bridge.sh", ["--require-final", "--all"]);
  assert.notEqual(gate.status, 0);
  assert.match(gate.stderr, /integration requires finalized numbers/);

  const dryRun = fixture.run("issue-doc-bridge.sh", ["finalize-provisional", "--dry-run"]);
  assert.equal(dryRun.status, 0, dryRun.stderr);
  assert.equal(existsSync(first.absolute), true, "dry run must not move files");

  const finalized = fixture.run("issue-doc-bridge.sh", ["finalize-provisional"]);
  assert.equal(finalized.status, 0, finalized.stderr);
  const result = JSON.parse(finalized.stdout);
  const ids = Object.fromEntries(result.finalized.map((entry) => [entry.provisionalId, entry]));
  assert.deepEqual(Object.values(ids).map((entry) => entry.documentId).sort(), ["T9002", "T9003"]);

  const firstFinal = ids[first.id];
  const finalText = readFileSync(path.join(fixture.root, firstFinal.documentPath), "utf8");
  assert.match(finalText, new RegExp(`^doc_id: ${firstFinal.documentId}$`, "m"));
  assert.match(finalText, new RegExp(`^provisional_id: ${first.id}$`, "m"));
  assert.match(finalText, new RegExp(`^document_issuance_receipt: ${firstFinal.receiptPath}$`, "m"));
  assert.match(finalText, new RegExp(`^checkpoint_ref: docs/checkpoints/${firstFinal.documentId}-execution\\.md$`, "m"));
  assert.equal(existsSync(first.absolute), false);
  assert.match(readFileSync(fixture.taskPath, "utf8"), new RegExp(`Follow-up: ${ids[second.id].documentId}`));
  assert.deepEqual(result.rebound, [`docs/checkpoints/${firstFinal.documentId}-execution.md`]);

  for (const [script, args] of [["validate-document-bridge.sh", ["--require-final", "--all"]], ["validate-execution-loop.sh", ["--all"]]]) {
    const check = fixture.run(script, args);
    assert.equal(check.status, 0, `${script}: ${check.stderr}`);
  }

  // Two branches finalizing the same number are detected after merge.
  copyFileSync(path.join(fixture.root, firstFinal.documentPath), path.join(fixture.docs, "tasks", `${firstFinal.documentId}-from-other-branch.md`));
  const duplicate = fixture.run("validate-document-bridge.sh", ["--all"]);
  assert.notEqual(duplicate.status, 0);
  assert.match(duplicate.stderr, new RegExp(`duplicate canonical number ${firstFinal.documentId}`));
});

test("dangling and duplicate temporary IDs fail closed", (t) => {
  const fixture = legacyTaskFixture(t, { profile: PROVISIONAL_PROFILE, prefix: "harness-provisional-bad-" });
  const doc = issue(fixture, "only-work");
  writeFileSync(fixture.taskPath, readFileSync(fixture.taskPath, "utf8").replace("- 관련 프로젝트 문서", "- 관련 프로젝트 문서\n- Lost: TMP-T-deadbeef"));
  const dangling = fixture.run("issue-doc-bridge.sh", ["check-provisional"]);
  assert.notEqual(dangling.status, 0);
  assert.match(dangling.stderr, /references unknown or already-finalized temporary ID TMP-T-deadbeef/);
  const refusedFinalize = fixture.run("issue-doc-bridge.sh", ["finalize-provisional"]);
  assert.notEqual(refusedFinalize.status, 0);
  assert.equal(existsSync(doc.absolute), true, "inconsistent provisional state must not be finalized");

  writeFileSync(fixture.taskPath, readFileSync(fixture.taskPath, "utf8").replace("\n- Lost: TMP-T-deadbeef", ""));
  copyFileSync(doc.absolute, doc.absolute.replace("only-work", "copy-of-work"));
  const duplicated = fixture.run("issue-doc-bridge.sh", ["check-provisional"]);
  assert.notEqual(duplicated.status, 0);
  assert.match(duplicated.stderr, new RegExp(`duplicate temporary ID ${doc.id}`));
});
