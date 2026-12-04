#!/usr/bin/env node
// Deterministic enforcement hook for Claude Code and Codex.
//
//   harness-guard pre-tool --tool claude|codex   (PreToolUse hook, JSON on stdin)
//   harness-guard stop     --tool claude|codex   (Stop hook, JSON on stdin)
//   harness-guard classify <path> [...]          (print the protected class of paths)
//
// Instructions are guidance; this hook is the enforcement layer for the small
// set of rules that must hold: AI does not silently change domain truth,
// human approval receipts, or the enforcement layer itself, and a turn does
// not end while the harness checks for the changed files fail.
//
// pre-tool: Claude Code gets permissionDecision "ask" so a person confirms the
// edit. Codex has no "ask" decision, so the edit is denied unless a person
// started the session with DOCUMENT_HARNESS_GUARD_ALLOW naming the class.
// Tool hooks are a guardrail, not a complete security boundary: shell commands
// are matched heuristically.

import { spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(SCRIPT_DIR, "..", "..");
export const PROTECTED_CLASSES = Object.freeze(["domain", "approval_receipts", "enforcement"]);
export const STOP_FAILURE_LIMIT = 3;

const CLASS_REASONS = {
  domain: "docs/design/ is DDD domain truth. Changing it needs a source-backed domain-modeling task and an exact-byte human or delegated-AI authority receipt (docs/guide/ddd-domain-design.md).",
  approval_receipts: "This is a human approval or decision receipt. AI may draft proposals but never self-approves (docs/governance/policy-to-evidence.md).",
  enforcement: "This file is part of the enforcement layer (validators, guard, hook settings, loop policy). Never weaken a check to finish work; a person must confirm changes to it.",
};

const APPROVAL_RECEIPT_RE = /(?:^|\/)human-[a-z0-9-]+-receipt[^/]*\.json$|(?:^|\/)(?:[A-Za-z0-9-]*-)?(?:approval|decision|activation|delegation|issuance)(?:-[a-z0-9-]+)?-receipt[^/]*\.json$|(?:^|\/)docs\/receipts\/(?:human-[^/]+|[A-Z][A-Z0-9-]*-(?:approval|decision|activation)[^/]*)\.json$/;

export function classifyPath(relativePath) {
  const file = relativePath.split(path.sep).join("/").replace(/^\.\//, "");
  if (file.startsWith("docs/_templates/") || file.startsWith("docs/examples/") || file.startsWith("tests/")) {
    return file.startsWith("docs/_templates/hooks/") ? "enforcement" : null;
  }
  if (file.startsWith("docs/design/")) return "domain";
  if (APPROVAL_RECEIPT_RE.test(file)) return "approval_receipts";
  if (
    /^docs\/bin\/(?:validate-[^/]+\.sh|verify|harness-guard)$/.test(file) ||
    /^docs\/lib\/[^/]+\.mjs$/.test(file) ||
    file === "docs/_indexes/execution-loop-policy.yaml" ||
    file === ".claude/settings.json" ||
    file === ".codex/hooks.json"
  ) return "enforcement";
  return null;
}

function toRelative(root, cwd, candidate) {
  if (typeof candidate !== "string" || candidate.length === 0) return null;
  const absolute = path.isAbsolute(candidate) ? candidate : path.resolve(cwd || root, candidate);
  const relative = path.relative(root, absolute);
  if (relative.startsWith("..") || path.isAbsolute(relative)) return null;
  return relative.split(path.sep).join("/");
}

const SHELL_WRITE_RE = /(?:^|[\s;&|(])(?:rm|mv|cp|tee|truncate|install|ln|chmod|dd|patch)\b|\bsed\s+(?:-[a-zA-Z]*\s+)*-i|\bperl\s+-[a-zA-Z]*i|>>?|\bgit\s+(?:checkout|restore|apply|rm|mv)\b/;
const SHELL_PATH_RE = /(?:\.\/)?((?:docs|\.claude|\.codex)\/[A-Za-z0-9._@+\-/]*[A-Za-z0-9_\-])/g;

// Paths a tool call may write, as repository-relative paths.
export function targetPaths(input, root = DEFAULT_ROOT) {
  const tool = input?.tool_name ?? "";
  const toolInput = input?.tool_input ?? {};
  const cwd = input?.cwd ?? root;
  const found = new Set();
  const add = (candidate) => {
    const relative = toRelative(root, cwd, candidate);
    if (relative) found.add(relative);
  };
  if (["Edit", "Write", "MultiEdit", "NotebookEdit"].includes(tool)) {
    add(toolInput.file_path);
    add(toolInput.notebook_path);
  } else if (tool === "apply_patch") {
    const patch = String(toolInput.command ?? toolInput.patch ?? toolInput.input ?? "");
    for (const match of patch.matchAll(/^\*\*\* (?:Add|Update|Delete) File: (.+)$/gm)) add(match[1].trim());
    for (const match of patch.matchAll(/^\*\*\* Move to: (.+)$/gm)) add(match[1].trim());
  } else if (tool === "Bash" || tool === "shell" || tool === "local_shell") {
    const command = Array.isArray(toolInput.command) ? toolInput.command.join(" ") : String(toolInput.command ?? "");
    if (SHELL_WRITE_RE.test(command)) {
      for (const match of command.matchAll(SHELL_PATH_RE)) add(match[1]);
    }
  }
  return [...found];
}

function protectedClassesFromProfile(root) {
  // document-harness.yaml may narrow the protected set:
  //   enforcement:
  //     guard:
  //       protect: [domain, approval_receipts]
  const file = path.join(root, "document-harness.yaml");
  if (!existsSync(file)) return PROTECTED_CLASSES;
  const text = readFileSync(file, "utf8");
  const block = text.match(/^enforcement:\n((?:[ \t]+.*\n?)+)/m);
  const inline = block?.[1].match(/^\s+protect:\s*\[([^\]]*)\]/m);
  if (!inline) return PROTECTED_CLASSES;
  const listed = inline[1].split(",").map((value) => value.trim()).filter(Boolean);
  return PROTECTED_CLASSES.filter((name) => listed.includes(name));
}

export function evaluatePreTool(input, { root = DEFAULT_ROOT, tool = "claude", env = process.env } = {}) {
  const active = protectedClassesFromProfile(root);
  const allowed = new Set(String(env.DOCUMENT_HARNESS_GUARD_ALLOW ?? "").split(",").map((value) => value.trim()).filter(Boolean));
  const hits = [];
  for (const file of targetPaths(input, root)) {
    const protectedClass = classifyPath(file);
    if (protectedClass && active.includes(protectedClass) && !allowed.has(protectedClass)) hits.push({ file, protectedClass });
  }
  if (hits.length === 0) return null;
  const classes = [...new Set(hits.map(({ protectedClass }) => protectedClass))];
  const reason = [
    `document-harness guard: ${hits.map(({ file }) => file).join(", ")}`,
    ...classes.map((name) => CLASS_REASONS[name]),
    tool === "codex"
      ? `Blocked. A person can allow this class for a session by starting it with DOCUMENT_HARNESS_GUARD_ALLOW=${classes.join(",")}.`
      : "A person must confirm this edit.",
  ].join(" ");
  return {
    hookSpecificOutput: {
      hookEventName: "PreToolUse",
      permissionDecision: tool === "codex" ? "deny" : "ask",
      permissionDecisionReason: reason,
    },
  };
}

function stateFile(root) {
  return path.join(root, ".document-harness", "guard", "stop-state.json");
}

export function evaluateStop(input, { root = DEFAULT_ROOT, runVerify } = {}) {
  const verify = runVerify ?? (() => {
    const cli = path.join(root, "docs", "bin", "verify");
    if (!existsSync(cli)) return { status: 0, stdout: "", stderr: "" };
    return spawnSync(cli, ["--changed", "--quiet"], { cwd: root, encoding: "utf8", maxBuffer: 16 * 1024 * 1024 });
  });
  const result = verify();
  const file = stateFile(root);
  const session = String(input?.session_id ?? "unknown");
  if ((result.status ?? 1) === 0) {
    if (existsSync(file)) writeFileSync(file, `${JSON.stringify({ session, signature: null, count: 0 })}\n`);
    return null;
  }
  const output = `${result.stdout ?? ""}${result.stderr ?? ""}`.trim();
  const signature = createHash("sha256").update(output.replace(/\d+ms|\d{4}-\d{2}-\d{2}T[0-9:.]+Z/g, "")).digest("hex");
  let previous = { session: null, signature: null, count: 0 };
  try { previous = JSON.parse(readFileSync(file, "utf8")); } catch { /* first failure */ }
  const count = previous.session === session && previous.signature === signature ? previous.count + 1 : 1;
  mkdirSync(path.dirname(file), { recursive: true });
  writeFileSync(file, `${JSON.stringify({ session, signature, count })}\n`);
  const tail = output.length > 3000 ? output.slice(-3000) : output;
  if (count >= STOP_FAILURE_LIMIT) {
    // Same failure three times in a row: stop retrying and hand the decision to a person.
    return {
      allowStop: true,
      message: `document-harness verify failed ${count} times in a row with the same result. Stopping so a person can decide.\n${tail}`,
    };
  }
  return {
    decision: "block",
    reason: `document-harness verify failed for the changed files (attempt ${count} of ${STOP_FAILURE_LIMIT}). Fix the cause; do not weaken a validator or shrink a goal. If the same failure remains after ${STOP_FAILURE_LIMIT} attempts, stop and ask the person.\n${tail}`,
  };
}

function readStdin() {
  try { return JSON.parse(readFileSync(0, "utf8") || "{}"); } catch { return {}; }
}

function option(args, name, fallback) {
  const index = args.indexOf(name);
  return index >= 0 && args[index + 1] ? args[index + 1] : fallback;
}

function main(argv) {
  const [command, ...rest] = argv;
  const tool = option(rest, "--tool", "claude");
  const root = path.resolve(option(rest, "--root", DEFAULT_ROOT));
  if (command === "classify") {
    for (const file of rest.filter((value) => !value.startsWith("--"))) {
      process.stdout.write(`${classifyPath(file) ?? "unprotected"}\t${file}\n`);
    }
    return 0;
  }
  if (command === "pre-tool") {
    const decision = evaluatePreTool(readStdin(), { root, tool });
    if (decision) process.stdout.write(`${JSON.stringify(decision)}\n`);
    return 0;
  }
  if (command === "stop") {
    const outcome = evaluateStop(readStdin(), { root });
    if (outcome?.decision === "block") process.stdout.write(`${JSON.stringify({ decision: outcome.decision, reason: outcome.reason })}\n`);
    else if (outcome?.allowStop) process.stdout.write(`${JSON.stringify({ systemMessage: outcome.message })}\n`);
    else if (tool === "codex") process.stdout.write("{}\n");
    return 0;
  }
  process.stderr.write("usage: harness-guard pre-tool|stop --tool claude|codex | classify <path>...\n");
  return 2;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
