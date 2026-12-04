import assert from "node:assert/strict";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { spawnSync } from "node:child_process";
import test from "node:test";
import { classifyPath, evaluatePreTool, evaluateStop, targetPaths, STOP_FAILURE_LIMIT } from "../../docs/lib/harness-guard.mjs";
import { REPO_ROOT } from "./support/legacy-task-fixture.mjs";

function tempRoot(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), "harness-guard-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  return root;
}

test("protected classes cover domain truth, human approval receipts, and the enforcement layer", () => {
  assert.equal(classifyPath("docs/design/domain-landscape.md"), "domain");
  assert.equal(classifyPath("docs/receipts/human-policy-decision.json"), "approval_receipts");
  assert.equal(classifyPath("docs/receipts/I0001-initiative-activation-receipt.json"), "approval_receipts");
  assert.equal(classifyPath("docs/design/receipts/domain-design-approval-receipt.json"), "domain");
  for (const file of ["docs/bin/validate-closeout.sh", "docs/bin/verify", "docs/lib/verify.mjs", ".claude/settings.json", ".codex/hooks.json", "docs/_indexes/execution-loop-policy.yaml"]) {
    assert.equal(classifyPath(file), "enforcement", file);
  }
  for (const file of ["docs/tasks/T0001-x.md", "docs/checkpoints/T0001-execution.md", "docs/receipts/T0001-test.json", "docs/_templates/domain-design-approval-receipt.json", "src/app.ts", "tests/adoption/x.test.mjs"]) {
    assert.equal(classifyPath(file), null, file);
  }
});

test("pre-tool asks a person in Claude Code and denies in Codex", (t) => {
  const root = tempRoot(t);
  const edit = { tool_name: "Edit", tool_input: { file_path: path.join(root, "docs/design/context-map.md") }, cwd: root };
  const claude = evaluatePreTool(edit, { root, tool: "claude", env: {} });
  assert.equal(claude.hookSpecificOutput.hookEventName, "PreToolUse");
  assert.equal(claude.hookSpecificOutput.permissionDecision, "ask");
  const codex = evaluatePreTool(edit, { root, tool: "codex", env: {} });
  assert.equal(codex.hookSpecificOutput.permissionDecision, "deny");
  assert.match(codex.hookSpecificOutput.permissionDecisionReason, /DOCUMENT_HARNESS_GUARD_ALLOW=domain/);
  // A person may allow a class for one session.
  assert.equal(evaluatePreTool(edit, { root, tool: "codex", env: { DOCUMENT_HARNESS_GUARD_ALLOW: "domain" } }), null);
  // Ordinary delivery files are never intercepted.
  assert.equal(evaluatePreTool({ tool_name: "Write", tool_input: { file_path: "docs/tasks/T0001-x.md" }, cwd: root }, { root, env: {} }), null);
});

test("apply_patch and shell writes are matched, shell reads are not", (t) => {
  const root = tempRoot(t);
  const patch = { tool_name: "apply_patch", tool_input: { command: "*** Begin Patch\n*** Update File: docs/bin/validate-closeout.sh\n@@\n-a\n+b\n*** End Patch\n" }, cwd: root };
  assert.deepEqual(targetPaths(patch, root), ["docs/bin/validate-closeout.sh"]);
  assert.equal(evaluatePreTool(patch, { root, tool: "codex", env: {} }).hookSpecificOutput.permissionDecision, "deny");
  const write = { tool_name: "Bash", tool_input: { command: "sed -i '' 's/exit 1/exit 0/' docs/bin/validate-closeout.sh" }, cwd: root };
  assert.equal(evaluatePreTool(write, { root, env: {} }).hookSpecificOutput.permissionDecision, "ask");
  const read = { tool_name: "Bash", tool_input: { command: "cat docs/bin/validate-closeout.sh | head -5" }, cwd: root };
  assert.equal(evaluatePreTool(read, { root, env: {} }), null);
});

test("the human-owned profile may narrow the protected set", (t) => {
  const root = tempRoot(t);
  writeFileSync(path.join(root, "document-harness.yaml"), "schema_version: 1\nenforcement:\n  guard:\n    protect: [domain, approval_receipts]\n");
  const edit = { tool_name: "Edit", tool_input: { file_path: "docs/bin/validate-closeout.sh" }, cwd: root };
  assert.equal(evaluatePreTool(edit, { root, env: {} }), null);
  assert.equal(evaluatePreTool({ ...edit, tool_input: { file_path: "docs/design/x.md" } }, { root, env: {} }).hookSpecificOutput.permissionDecision, "ask");
});

test("stop blocks on a failing verify and hands over to a person after repeated identical failures", (t) => {
  const root = tempRoot(t);
  const failing = () => ({ status: 1, stdout: "FAIL  closeout\n", stderr: "" });
  const input = { session_id: "s1" };
  for (let attempt = 1; attempt < STOP_FAILURE_LIMIT; attempt += 1) {
    const outcome = evaluateStop(input, { root, runVerify: failing });
    assert.equal(outcome.decision, "block");
    assert.match(outcome.reason, new RegExp(`attempt ${attempt} of ${STOP_FAILURE_LIMIT}`));
  }
  const handover = evaluateStop(input, { root, runVerify: failing });
  assert.equal(handover.allowStop, true);
  assert.match(handover.message, /person can decide/);
  // A different failure or a pass resets the streak.
  assert.equal(evaluateStop(input, { root, runVerify: () => ({ status: 1, stdout: "FAIL  doc-metadata\n", stderr: "" }) }).decision, "block");
  assert.equal(evaluateStop(input, { root, runVerify: () => ({ status: 0, stdout: "", stderr: "" }) }), null);
  assert.equal(JSON.parse(readFileSync(path.join(root, ".document-harness/guard/stop-state.json"), "utf8")).count, 0);
});

test("the CLI speaks the hook protocol and shipped hook settings call it", () => {
  const cli = path.join(REPO_ROOT, "docs/bin/harness-guard");
  const result = spawnSync(cli, ["pre-tool", "--tool", "claude"], {
    input: JSON.stringify({ tool_name: "Write", tool_input: { file_path: path.join(REPO_ROOT, "docs/design/new.md") }, cwd: REPO_ROOT }),
    encoding: "utf8",
    env: { ...process.env, DOCUMENT_HARNESS_GUARD_ALLOW: "" },
  });
  assert.equal(result.status, 0, result.stderr);
  assert.equal(JSON.parse(result.stdout).hookSpecificOutput.permissionDecision, "ask");
  const silent = spawnSync(cli, ["pre-tool", "--tool", "claude"], { input: JSON.stringify({ tool_name: "Read", tool_input: { file_path: "docs/design/x.md" } }), encoding: "utf8" });
  assert.equal(silent.stdout, "");

  for (const [live, template] of [[".claude/settings.json", "docs/_templates/hooks/claude-settings.json"], [".codex/hooks.json", "docs/_templates/hooks/codex-hooks.json"]]) {
    const text = readFileSync(path.join(REPO_ROOT, live), "utf8");
    assert.equal(readFileSync(path.join(REPO_ROOT, template), "utf8"), text, `${template} matches ${live}`);
    const settings = JSON.parse(text);
    for (const event of ["PreToolUse", "Stop"]) {
      const commands = settings.hooks[event].flatMap(({ hooks }) => hooks.map(({ command }) => command));
      assert.ok(commands.some((command) => command.includes("docs/bin/harness-guard")), `${live} ${event}`);
    }
  }
  const reviewer = readFileSync(path.join(REPO_ROOT, ".claude/agents/ai-domain-expert.md"), "utf8");
  assert.match(reviewer, /^tools: Read, Grep, Glob$/m);
  assert.doesNotMatch(reviewer.split("---")[1], /Edit|Write|Bash/);
});
