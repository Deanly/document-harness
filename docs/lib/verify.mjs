#!/usr/bin/env node
// Single verification entrypoint for the document harness.
//
//   ./docs/bin/verify --changed [--base <git-ref>]   checks selected by the changed files (fast, default)
//   ./docs/bin/verify --all                           every check
//   ./docs/bin/verify --list                          show the checks and when they run
//   options: --json (one machine-readable report), --quiet (print only failures)
//
// Each check is one of the deterministic validators in docs/bin/. A failing
// check prints what failed and how to fix it. Exit code 0 means every selected
// check passed.

import { spawnSync } from "node:child_process";
import { existsSync, readFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(SCRIPT_DIR, "..", "..");

const DELIVERY = /^docs\/(?:tasks|projects|initiatives|qa|checkpoints|receipts)\//;
const ENTRY = /^(?:AGENTS\.md|CLAUDE\.md|README\.md|document-harness\.yaml|\.agents\/|\.claude\/|\.codex\/|docs\/(?:README|ADOPT|EXECUTE)\.md|docs\/(?:_templates|bin|lib|schemas|releases|guide|architecture|governance|_indexes)\/)/;

// Order matters for --all: cheap, local checks first.
export const CHECKS = Object.freeze([
  {
    id: "doc-metadata",
    script: "validate-doc-metadata.sh",
    args: ["--all"],
    when: (file) => /^docs\/.*\.md$/.test(file),
    runsWhen: "any docs/**/*.md changed",
    fix: "Make frontmatter created/updated equal the first-screen Created/Updated bullets, and keep the newest Change Log date <= updated.",
  },
  {
    id: "execution-loop",
    script: "validate-execution-loop.sh",
    args: ["--all"],
    when: (file) => DELIVERY.test(file) || file === "document-harness.yaml" || file === "docs/_indexes/execution-loop-policy.yaml" || /^docs\/_templates\/(?:task|execution-)/.test(file),
    runsWhen: "task, checkpoint, receipt, loop policy, or profile changed",
    fix: "Update the checkpoint after the task changed (source_hash, loop_state mirror, budget, attention), or fix the task execution contract fields named in the error.",
  },
  {
    id: "closeout",
    script: "validate-closeout.sh",
    args: ["--all"],
    when: (file) => DELIVERY.test(file),
    runsWhen: "initiative, project, task, QA, checkpoint, or receipt changed",
    fix: "A done/closed document needs every Goal ID verified with evidence refs that resolve, loop_state succeeded, and no open attention. Reopen the document or add the missing evidence; never shrink the goal.",
  },
  {
    id: "domain-design",
    script: "validate-domain-design.sh",
    args: ["--all"],
    when: (file) => file.startsWith("docs/design/") || /^docs\/_templates\/design/.test(file),
    runsWhen: "docs/design/ changed",
    fix: "docs/design/ needs an exact-byte authority receipt. After a model change, record a new human-confirmed or in-fence delegated-AI receipt instead of editing the old one.",
  },
  {
    id: "domain-lineage",
    script: "validate-domain-lineage.sh",
    args: ["--all"],
    when: (file) => file.startsWith("docs/design/") || DELIVERY.test(file),
    runsWhen: "docs/design/ or a delivery document changed",
    fix: "Link the delivery document to the current model IDs and revision of the affected bounded contexts.",
  },
  {
    id: "domain-supervision",
    script: "validate-domain-supervision.sh",
    args: ["--all"],
    when: (file) => file.startsWith("docs/design/") || DELIVERY.test(file),
    runsWhen: "docs/design/ or a delivery document changed",
    fix: "Ask the ai-domain-expert role for a supervision review bound to the current task, model, and implementation bytes; unresolved meaning needs a human decision.",
  },
  {
    id: "external-approval",
    script: "validate-external-approval.sh",
    args: ["--all"],
    when: (file) => file === "document-harness.yaml" || /receipt[^/]*\.json$/.test(file) || file.startsWith("docs/receipts/"),
    runsWhen: "a receipt or the profile changed",
    fix: "Receipts decided after orchestrator.external_approval.enforce_from need an externalAuthority reference that the approval ledger confirms.",
  },
  {
    id: "document-bridge",
    script: "validate-document-bridge.sh",
    args: ["--all"],
    when: (file) => /^docs\/(?:tasks|projects|initiatives|qa)\//.test(file),
    runsWhen: "a numbered document changed",
    fix: "Issue numbered documents through docs/bin/issue-doc-bridge.sh (serial or provisional) instead of creating them by hand.",
  },
  {
    id: "doc-retrieval",
    script: "validate-doc-retrieval.sh",
    args: [],
    when: (file) => file.startsWith("docs/_indexes/") || file === "docs/architecture/retrieval-plane.md" || file === "docs/README.md",
    runsWhen: "an index or the retrieval contract changed",
    fix: "Regenerate or correct the index entry named in the error; an index never overrides the source document.",
  },
  {
    id: "harness-foundation",
    script: "validate-harness-foundation.sh",
    args: [],
    when: (file) => ENTRY.test(file),
    runsWhen: "harness instructions, templates, scripts, or guides changed",
    fix: "When a document rule changes, update the template, the guide that explains it, and the validator in the same change.",
  },
  {
    id: "harness-adoption",
    script: "validate-harness-adoption.sh",
    args: [],
    when: (file) => ENTRY.test(file) || file.startsWith("runtime/"),
    runsWhen: "harness instructions, release manifest, adoption CLI, or runtime changed",
    fix: "List every distributed file in docs/releases/document-harness-v1.json and keep adoption templates in step with their sources.",
  },
  {
    id: "codex-readiness",
    script: "validate-codex-readiness.sh",
    args: [],
    when: (file) => ENTRY.test(file),
    runsWhen: "harness instructions, templates, scripts, or guides changed",
    fix: "Keep AGENTS.md/CLAUDE.md within their size limits and make entry documents reference the contracts named in the error.",
  },
]);

function git(root, args) {
  const result = spawnSync("git", args, { cwd: root, encoding: "utf8", maxBuffer: 64 * 1024 * 1024 });
  return result.status === 0 ? result.stdout : null;
}

export function changedFiles(root, base = null) {
  const files = new Set();
  const collect = (output) => {
    for (const line of (output ?? "").split("\n")) if (line.trim()) files.add(line.trim());
  };
  if (git(root, ["rev-parse", "--is-inside-work-tree"]) === null) return null;
  if (base) collect(git(root, ["diff", "--name-only", `${base}...HEAD`]));
  collect(git(root, ["diff", "--name-only", "HEAD"]));
  collect(git(root, ["diff", "--name-only", "--cached"]));
  collect(git(root, ["ls-files", "--others", "--exclude-standard"]));
  return [...files].sort();
}

// Process tier (docs/guide/process-tiers.md). light work has no numbered
// documents, so only document hygiene checks apply unless such a file changed.
export function readTier(root) {
  const file = path.join(root, "document-harness.yaml");
  if (!existsSync(file)) return "standard";
  const match = readFileSync(file, "utf8").match(/^process:\n(?:[ \t]+.*\n)*?[ \t]+default_tier:\s*([a-z]+)/m);
  return ["light", "standard", "governed"].includes(match?.[1]) ? match[1] : "standard";
}

export function selectChecks({ root, mode, files }) {
  const available = CHECKS.filter(({ script }) => existsSync(path.join(root, "docs", "bin", script)));
  if (mode === "all" || files === null) return available;
  return available.filter(({ when }) => files.some((file) => when(file)));
}

function runCheck(root, check) {
  const started = Date.now();
  const result = spawnSync(path.join(root, "docs", "bin", check.script), [...check.args, "--json"], {
    cwd: root,
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
  });
  let report = null;
  try { report = JSON.parse(result.stdout); } catch { /* fall back to raw output */ }
  const exitCode = result.status ?? 1;
  const failures = report?.failures ?? (exitCode === 0 ? [] : [{
    message: `${result.stdout ?? ""}${result.stderr ?? ""}`.trim().split("\n").slice(-5).join(" | ") || `${check.script} exited ${exitCode}`,
    paths: [],
  }]);
  return {
    id: check.id,
    command: `./docs/bin/${check.script}${check.args.length ? ` ${check.args.join(" ")}` : ""}`,
    status: exitCode === 0 ? "passed" : "failed",
    exitCode,
    durationMs: Date.now() - started,
    failures,
    warnings: report?.warnings ?? [],
    summary: report?.summary ?? "",
    ...(exitCode === 0 ? {} : { fix: check.fix }),
  };
}

function whitespaceCheck(root) {
  const started = Date.now();
  const result = spawnSync("git", ["diff", "--check", "HEAD"], { cwd: root, encoding: "utf8" });
  const exitCode = result.status ?? 1;
  return {
    id: "git-diff-check",
    command: "git diff --check HEAD",
    status: exitCode === 0 ? "passed" : "failed",
    exitCode,
    durationMs: Date.now() - started,
    failures: exitCode === 0 ? [] : result.stdout.trim().split("\n").slice(0, 20).map((message) => ({ message, paths: [] })),
    warnings: [],
    summary: "",
    ...(exitCode === 0 ? {} : { fix: "Remove trailing whitespace and conflict markers from the listed lines." }),
  };
}

export function verify({ root = DEFAULT_ROOT, mode = "changed", base = null } = {}) {
  const startedAt = new Date();
  const files = mode === "changed" ? changedFiles(root, base) : null;
  const checks = selectChecks({ root, mode, files });
  const results = checks.map((check) => runCheck(root, check));
  if (git(root, ["rev-parse", "--verify", "HEAD"]) !== null) results.push(whitespaceCheck(root));
  const failed = results.filter(({ status }) => status !== "passed");
  return {
    schemaVersion: 1,
    kind: "document-harness.verify-result",
    mode: files === null && mode === "changed" ? "all" : mode,
    tier: readTier(root),
    status: failed.length === 0 ? "passed" : "failed",
    exitCode: failed.length === 0 ? 0 : 1,
    startedAt: startedAt.toISOString(),
    durationMs: Date.now() - startedAt.getTime(),
    changedFiles: files,
    checks: results,
    failedChecks: failed.map(({ id }) => id),
  };
}

function printHuman(report, quiet) {
  const out = [];
  for (const check of report.checks) {
    if (check.status === "passed") {
      if (!quiet) out.push(`ok    ${check.id} (${check.durationMs}ms)`);
      continue;
    }
    out.push(`FAIL  ${check.id}  ${check.command}`);
    for (const failure of check.failures.slice(0, 10)) out.push(`      - ${failure.message}`);
    if (check.failures.length > 10) out.push(`      - ... ${check.failures.length - 10} more`);
    out.push(`      fix: ${check.fix}`);
  }
  if (report.status === "passed") {
    if (!quiet) {
      out.push(report.checks.length <= 1 && report.mode === "changed"
        ? "verify passed: no harness surface changed."
        : `verify passed: ${report.checks.length} check(s), mode ${report.mode}.`);
    }
  } else {
    out.push(`verify failed: ${report.failedChecks.join(", ")}. Fix the cause; do not weaken a validator or shrink a goal.`);
  }
  if (out.length) process.stdout.write(`${out.join("\n")}\n`);
}

function main(argv) {
  const args = new Set(argv);
  const value = (name) => {
    const index = argv.indexOf(name);
    return index >= 0 ? argv[index + 1] : null;
  };
  if (args.has("--help") || args.has("-h")) {
    process.stdout.write("Usage: ./docs/bin/verify [--changed [--base <git-ref>] | --all | --list] [--json] [--quiet]\n");
    return 0;
  }
  const root = path.resolve(value("--root") ?? DEFAULT_ROOT);
  if (args.has("--list")) {
    for (const check of CHECKS) process.stdout.write(`${check.id}\t./docs/bin/${check.script}\t${check.runsWhen}\n`);
    return 0;
  }
  const report = verify({ root, mode: args.has("--all") ? "all" : "changed", base: value("--base") });
  if (args.has("--json")) process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  else printHuman(report, args.has("--quiet"));
  return report.exitCode;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
