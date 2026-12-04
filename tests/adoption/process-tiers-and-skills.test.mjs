import assert from "node:assert/strict";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { loadHarnessProfile } from "../../docs/lib/harness-profile.mjs";
import { projectCheckpoint, PROSE_SECTIONS } from "../../docs/lib/checkpoint-state.mjs";
import { REPO_ROOT } from "./support/legacy-task-fixture.mjs";

const read = (file) => readFileSync(path.join(REPO_ROOT, file), "utf8");
const SKILLS = ["harness-adopt", "harness-issue", "harness-checkpoint", "harness-closeout", "harness-domain-review"];

function tempRoot(t, profile) {
  const root = mkdtempSync(path.join(os.tmpdir(), "harness-tiers-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  if (profile !== undefined) writeFileSync(path.join(root, "document-harness.yaml"), profile);
  return root;
}

test("process tiers default to light and only a valid floor is accepted", (t) => {
  assert.equal(loadHarnessProfile(tempRoot(t)).process.minimumTier, "light");
  assert.equal(loadHarnessProfile(tempRoot(t, "process:\n  minimum_tier: governed\n")).process.minimumTier, "governed");
  assert.throws(() => loadHarnessProfile(tempRoot(t, "process:\n  minimum_tier: none\n")), /process.minimum_tier/);
  assert.throws(() => loadHarnessProfile(tempRoot(t, "enforcement:\n  guard:\n    protect: [everything]\n")), /enforcement.guard.protect/);
  const guide = read("docs/guide/process-tiers.md");
  for (const tier of ["`light`", "`standard`", "`governed`"]) assert.match(guide, new RegExp(tier));
  assert.match(read("docs/_templates/document-harness.yaml"), /process:\n(?:  #.*\n)+  minimum_tier: light\n/);
});

test("the checkpoint layout no longer needs an orchestrator", (t) => {
  assert.equal(loadHarnessProfile(tempRoot(t)).executionLoop.checkpointLayout, "single");
  assert.equal(loadHarnessProfile(tempRoot(t, "execution_loop:\n  checkpoint_layout: per-assignment\n")).orchestrator.checkpointLayout, "per-assignment");
  // 1.9 profiles that set the orchestrator key keep working.
  assert.equal(loadHarnessProfile(tempRoot(t, "orchestrator:\n  enabled: true\n  system: lab\n  checkpoint_layout: per-assignment\n")).executionLoop.checkpointLayout, "per-assignment");
});

test("EXECUTE load order is tier-based instead of a fixed numbered sequence", () => {
  for (const file of ["docs/EXECUTE.md", "docs/_templates/adoption/execute.md"]) {
    const text = read(file);
    const loadOrder = text.slice(text.indexOf("## Load Order"), text.indexOf("## Governance Gate"));
    assert.doesNotMatch(loadOrder, /^\d+\. /m, `${file} has no numbered reading sequence`);
    for (const tier of ["`light`", "`standard`", "`governed`"]) assert.match(loadOrder, new RegExp(tier), file);
    assert.match(loadOrder, /docs\/guide\/process-tiers\.md/);
    assert.match(loadOrder, /minimal_profiles/);
  }
});

test("task skills are short, routed, and mirrored by thin Claude adapters", () => {
  const router = read(".agents/skills/operate-document-harness/SKILL.md");
  for (const name of SKILLS) {
    const canonical = read(`.agents/skills/${name}/SKILL.md`);
    const adapter = read(`.claude/skills/${name}/SKILL.md`);
    const description = canonical.match(/^description: (.+)$/m)[1];
    assert.match(canonical, new RegExp(`^---\\nname: ${name}\\n`));
    assert.ok(description.length >= 80 && description.length <= 1024, `${name} description length`);
    assert.match(description, /Use when/);
    assert.ok(canonical.split("\n").length <= 60, `${name} stays short`);
    assert.equal(adapter.match(/^description: (.+)$/m)[1], description, `${name} adapter shares the trigger description`);
    assert.match(adapter, new RegExp(`\\.agents/skills/${name}/SKILL\\.md`));
    assert.match(router, new RegExp(`skill \`${name}\``), `router routes to ${name}`);
    for (const reference of canonical.matchAll(/`((?:docs|\.claude|\.agents)\/[A-Za-z0-9_.\/-]+\.(?:md|json|yaml|mjs|sh))`/g)) {
      assert.equal(existsSync(path.join(REPO_ROOT, reference[1])), true, `${name} references existing ${reference[1]}`);
    }
  }
});

test("checkpoint templates carry the prose plan and project to machine state", (t) => {
  const root = tempRoot(t);
  for (const template of ["docs/_templates/execution-checkpoint.md", "docs/_templates/execution-assignment-checkpoint.md"]) {
    const text = read(template);
    for (const title of PROSE_SECTIONS) assert.match(text, new RegExp(`^## ${title}$`, "m"), `${template} has ${title}`);
  }
  const rendered = read("docs/_templates/execution-checkpoint.md")
    .replaceAll("{{TASK_ID}}", "T0001")
    .replaceAll("{{ATTEMPT_SEQ}}", "1")
    .replaceAll("{{CHECKPOINT_SEQ}}", "1")
    .replaceAll("{{SOURCE_HASH}}", "a".repeat(64))
    .replaceAll("{{TIMESTAMP}}", "2026-12-05T00:00:00Z")
    .replace("- [ ] 아직 기록 없음", "- [x] (2026-12-05) Read the task\n- [ ] Implement W1");
  const file = path.join(root, "T0001-execution.md");
  writeFileSync(file, rendered);
  const projected = projectCheckpoint(file, root);
  assert.equal(projected.kind, "document-harness.checkpoint-state");
  assert.equal(projected.state.task_id, "T0001");
  assert.equal(projected.state.loop_state, "ready");
  assert.equal(projected.state.budget.mode, "advisory");
  assert.deepEqual({ total: projected.progress.total, done: projected.progress.done }, { total: 2, done: 1 });
  assert.deepEqual(Object.values(projected.proseSections), [true, true, true, true]);
  const cli = spawnSync(path.join(REPO_ROOT, "docs/bin/checkpoint-state"), [file, "--root", root], { encoding: "utf8" });
  assert.equal(cli.status, 0, cli.stderr);
  assert.equal(JSON.parse(cli.stdout).checkpointSha256, projected.checkpointSha256);
});
