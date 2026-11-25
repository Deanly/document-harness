#!/usr/bin/env node
// Machine-readable wrapper for docs/bin/validate-*.sh. A validator invoked with
// --json re-executes itself without the flag under this wrapper, which captures
// the unchanged human output and exit code and prints one JSON report:
//
//   {"schemaVersion":1,"kind":"document-harness.validator-result",
//    "validator":"validate-closeout.sh","status":"passed|failed","exitCode":0,
//    "targets":[...],"failures":[{"message":"...","paths":["docs/..."]}],
//    "warnings":[...],"summary":"Validated 3 doc(s)."}
//
// The exit code is the validator's own exit code, so callers can rely on either.

import { spawnSync } from "node:child_process";
import path from "node:path";
import { realpathSync } from "node:fs";
import { fileURLToPath } from "node:url";

const FAILURE_RE = /^(?:error|ERROR|FAIL|FAILED)\b[:\s]\s*/;
const WARNING_RE = /^(?:warning|WARNING|WARN)\b[:\s]\s*/;
const PATH_RE = /(?:^|[\s'"`(<:=,])((?:docs|runtime|tests|\.agents|\.claude)\/[A-Za-z0-9._@+\-/]*[A-Za-z0-9_\-/]|AGENTS\.md|CLAUDE\.md|README\.md|document-harness\.yaml)/g;

export function extractPaths(message, repoRoot = null) {
  const found = new Set();
  for (const match of message.matchAll(PATH_RE)) {
    let candidate = match[1].replace(/[.,:;]+$/, "");
    if (repoRoot && path.isAbsolute(candidate)) candidate = path.relative(repoRoot, candidate);
    found.add(candidate);
  }
  return [...found];
}

export function summarize({ validator, targets, exitCode, stdout, stderr, repoRoot }) {
  const failures = [];
  const warnings = [];
  const lines = `${stdout}\n${stderr}`.split(/\r?\n/).map((line) => line.trimEnd()).filter(Boolean);
  const roots = [].concat(repoRoot ?? []).filter(Boolean);
  const normalize = (line) => roots.reduce((value, root) => value.split(`${root}/`).join(""), line);
  for (const raw of lines) {
    const line = normalize(raw);
    if (FAILURE_RE.test(line)) {
      const message = line.replace(FAILURE_RE, "");
      failures.push({ message, paths: extractPaths(message) });
    } else if (WARNING_RE.test(line)) {
      const message = line.replace(WARNING_RE, "");
      warnings.push({ message, paths: extractPaths(message) });
    }
  }
  if (exitCode !== 0 && failures.length === 0) {
    const tail = lines.slice(-5).map(normalize);
    failures.push({ message: tail.join(" | ") || `${validator} exited ${exitCode}`, paths: extractPaths(tail.join(" ")) });
  }
  const summaryLine = [...lines].reverse().map(normalize).find((line) => !FAILURE_RE.test(line) && !WARNING_RE.test(line)) ?? "";
  return {
    schemaVersion: 1,
    kind: "document-harness.validator-result",
    validator,
    status: exitCode === 0 ? "passed" : "failed",
    exitCode,
    targets,
    failures,
    warnings,
    summary: summaryLine,
  };
}

function main(argv) {
  const separator = argv.indexOf("--");
  if (separator < 0 || separator === argv.length - 1) {
    process.stderr.write("usage: validator-json.mjs --validator <name> [--root <repository>] -- <command> [args...]\n");
    process.exit(2);
  }
  let validator = null;
  let repoRoot = process.cwd();
  const head = argv.slice(0, separator);
  for (let index = 0; index < head.length; index += 1) {
    if (head[index] === "--validator") validator = head[++index];
    else if (head[index] === "--root") repoRoot = head[++index];
  }
  const [command, ...args] = argv.slice(separator + 1);
  const result = spawnSync(command, args, {
    encoding: "utf8",
    maxBuffer: 64 * 1024 * 1024,
    env: { ...process.env, DOCUMENT_HARNESS_VALIDATOR_JSON: "1" },
  });
  const exitCode = result.error ? 127 : (result.status ?? 1);
  const report = summarize({
    validator: validator ?? path.basename(command),
    targets: args,
    exitCode,
    stdout: result.stdout ?? "",
    stderr: `${result.stderr ?? ""}${result.error ? `\nerror: ${result.error.message}` : ""}`,
    // Validators may print logical (/var/...) or canonical (/private/var/...) paths.
    repoRoot: [...new Set([path.resolve(repoRoot), realpathSync(repoRoot)])].sort((left, right) => right.length - left.length),
  });
  process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  process.exit(exitCode);
}

let invokedPath = null;
if (process.argv[1]) {
  try {
    invokedPath = realpathSync(process.argv[1]);
  } catch {
    invokedPath = null;
  }
}
if (invokedPath && invokedPath === realpathSync(fileURLToPath(import.meta.url))) {
  main(process.argv.slice(2));
}
