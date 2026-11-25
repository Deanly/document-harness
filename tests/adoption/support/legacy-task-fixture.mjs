// Shared fixture: an installed copy of docs/ with an explicit legacy umbrella
// project and one execution_contract v1 task, so validator behavior can be
// exercised without building a full receipt-backed Initiative lineage.
import { createHash } from "node:crypto";
import { execFileSync, spawnSync } from "node:child_process";
import { chmodSync, cpSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "..", "..", "..");

export function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

export function git(root, ...args) {
  return execFileSync("git", ["-C", root, ...args], { encoding: "utf8" }).trim();
}

function render(templatePath, replacements) {
  let source = readFileSync(templatePath, "utf8");
  for (const [token, value] of Object.entries(replacements)) source = source.replaceAll(`{{${token}}}`, value);
  return source;
}

export function legacyTaskFixture(t, { profile = null, prefix = "harness-orchestrator-" } = {}) {
  const root = mkdtempSync(path.join(os.tmpdir(), prefix));
  const docs = path.join(root, "docs");
  cpSync(path.join(REPO_ROOT, "docs"), docs, { recursive: true });
  t.after(() => rmSync(root, { recursive: true, force: true }));
  for (const name of readdirSync(path.join(docs, "bin"))) chmodSync(path.join(docs, "bin", name), 0o755);
  git(root, "init", "-q", "-b", "main");
  git(root, "config", "user.name", "Orchestrator Fixture");
  git(root, "config", "user.email", "orchestrator-fixture@example.invalid");
  for (const dir of ["projects", "tasks", "checkpoints", "receipts"]) mkdirSync(path.join(docs, dir), { recursive: true });
  if (profile !== null) writeFileSync(path.join(root, "document-harness.yaml"), profile);

  const projectPath = path.join(docs, "projects", "P9001-legacy-platform.md");
  writeFileSync(projectPath, `---
type: project
doc_id: P9001
status: active
project_role: umbrella
umbrella_initiative: Legacy Platform
parent_umbrella_project: self
---

# P9001 Legacy Platform
`);
  const taskPath = path.join(docs, "tasks", "T9001-orchestrated-work.md");
  const task = render(path.join(docs, "_templates", "task.md"), {
    DOC_ID: "T9001",
    TITLE: "orchestrated-work",
    RELATED_PROJECT: "P9001",
    DATE: "2026-11-26",
  })
    .replace(/^lineage_contract: v2\n/m, "")
    .replace(/^related_project: P9001$/m, "related_umbrella_project: docs/projects/P9001-legacy-platform.md")
    .replace(/^- Related Project: P9001$/m, "- Related Umbrella Project: docs/projects/P9001-legacy-platform.md");
  writeFileSync(taskPath, task);

  const run = (script, args = []) => spawnSync(path.join(docs, "bin", script), args, {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 16 * 1024 * 1024,
  });
  return { root, docs, taskPath, task, run };
}

// Turns the fixture task into an active/running execution with a checkpoint
// rendered from the distributed template. `mutateCheckpoint` edits checkpoint
// text after the task hash is bound; `mutateTask` edits the task before hashing.
export function activateWithCheckpoint(fixture, { mutateTask = (s) => s, mutateCheckpoint = (s) => s, taskId = "T9001", taskPath = fixture.taskPath, checkpointRef = `docs/checkpoints/${taskId}-execution.md` } = {}) {
  const { root, docs } = fixture;
  let task = readFileSync(taskPath, "utf8")
    .replace(/^status: draft$/m, "status: active")
    .replace(/^- Status: draft$/m, "- Status: active")
    // Execution-loop checks only: closeout of an active v2 task additionally needs
    // a real AI Domain Expert supervision review, which these fixtures do not model.
    .replace(/^domain_contract: v2\n/m, "")
    .replace(/^- Domain Contract: v2\n/m, "")
    .replace(/^loop_state: ready$/m, "loop_state: running")
    .replace(/^- Loop State: ready$/m, "- Loop State: running")
    .replace(/^checkpoint_ref:$/m, `checkpoint_ref: ${checkpointRef}`);
  task = mutateTask(task);
  writeFileSync(taskPath, task);
  let checkpoint = readFileSync(path.join(docs, "_templates", "execution-checkpoint.md"), "utf8")
    .replaceAll("{{TASK_ID}}", taskId)
    .replaceAll("{{ATTEMPT_SEQ}}", "1")
    .replaceAll("{{CHECKPOINT_SEQ}}", "1")
    .replaceAll("{{SOURCE_HASH}}", sha256(task))
    .replaceAll("{{TIMESTAMP}}", "2026-11-26T00:00:00Z")
    .replace(/^loop_state: ready$/m, "loop_state: running");
  checkpoint = mutateCheckpoint(checkpoint);
  const checkpointPath = path.join(root, checkpointRef);
  mkdirSync(path.dirname(checkpointPath), { recursive: true });
  writeFileSync(checkpointPath, checkpoint);
  return { task, checkpoint, checkpointPath };
}
