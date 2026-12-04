#!/usr/bin/env node
// Documentation gardener: finds documents that have probably gone stale.
//
//   ./docs/bin/doc-garden [--max-age-days 180] [--json] [--strict]
//
// It reports, and never edits:
//   - stale:        a current/active document not updated for --max-age-days
//   - broken-ref:   a backticked or linked repository path that does not exist
//   - stalled-work: an active task or non-terminal checkpoint with no update
//                   for --stalled-days (default 30)
// Exit code is 0 unless --strict is given and something was found, so it can
// run on a schedule without blocking delivery.

import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(SCRIPT_DIR, "..", "..");
const SKIP_DIRS = new Set(["node_modules", ".git", ".document-harness", "_templates", "examples", "fixtures", "baselines"]);
const LIVE_STATUSES = new Set(["current", "active", "approved", "effective"]);
const REF_RE = /`((?:docs|runtime|tests|\.agents|\.claude|\.codex)\/[A-Za-z0-9_.@+\-/]+\.(?:md|json|ya?ml|mjs|sh))`|\]\((?!https?:|#|mailto:)([^)\s#]+)(?:#[^)]*)?\)/g;

function walk(root, directory, files = []) {
  for (const entry of readdirSync(path.join(root, directory), { withFileTypes: true })) {
    if (SKIP_DIRS.has(entry.name)) continue;
    const relative = directory ? `${directory}/${entry.name}` : entry.name;
    if (entry.isDirectory()) walk(root, relative, files);
    else if (entry.isFile() && entry.name.endsWith(".md")) files.push(relative);
  }
  return files;
}

function frontmatter(text) {
  const match = text.match(/^---\n([\s\S]*?)\n---\n/);
  if (!match) return {};
  const fields = {};
  for (const line of match[1].split("\n")) {
    const pair = line.match(/^([a-z_]+):\s*(.*)$/);
    if (pair) fields[pair[1]] = pair[2].replace(/^["']|["']$/g, "");
  }
  return fields;
}

function ageDays(date, now) {
  const time = Date.parse(date);
  return Number.isNaN(time) ? null : Math.floor((now - time) / 86400000);
}

export function garden({ root = DEFAULT_ROOT, maxAgeDays = 180, stalledDays = 30, now = Date.now() } = {}) {
  const findings = [];
  const files = [
    ...["AGENTS.md", "CLAUDE.md", "README.md"].filter((file) => existsSync(path.join(root, file))),
    ...(existsSync(path.join(root, "docs")) ? walk(root, "docs") : []),
    ...(existsSync(path.join(root, ".agents")) ? walk(root, ".agents") : []),
  ];
  for (const file of files) {
    const text = readFileSync(path.join(root, file), "utf8");
    const meta = frontmatter(text);
    const age = meta.updated ? ageDays(meta.updated, now) : null;
    if (LIVE_STATUSES.has(meta.status) && age !== null) {
      const stalled = meta.type === "task" && age > stalledDays;
      if (stalled) {
        findings.push({ kind: "stalled-work", path: file, ageDays: age, message: `active task not updated for ${age} days` });
      } else if (age > maxAgeDays) {
        findings.push({ kind: "stale", path: file, ageDays: age, message: `status ${meta.status} but not updated for ${age} days` });
      }
    }
    if (meta.type === "execution-checkpoint" && !["succeeded", "stopped"].includes(meta.loop_state)) {
      const recorded = meta.recorded_at ? ageDays(meta.recorded_at, now) : null;
      if (recorded !== null && recorded > stalledDays) {
        findings.push({ kind: "stalled-work", path: file, ageDays: recorded, message: `checkpoint in ${meta.loop_state} not recorded for ${recorded} days` });
      }
    }
    const seen = new Set();
    for (const match of text.matchAll(REF_RE)) {
      const raw = match[1] ?? match[2];
      if (!raw || raw.includes("<") || raw.includes("{{") || raw.includes("*")) continue;
      const target = match[1] ? raw : path.posix.normalize(path.posix.join(path.posix.dirname(file), raw));
      if (target.startsWith("..") || seen.has(target)) continue;
      seen.add(target);
      if (!existsSync(path.join(root, target))) {
        findings.push({ kind: "broken-ref", path: file, reference: target, message: `references missing ${target}` });
      }
    }
  }
  const counts = {};
  for (const { kind } of findings) counts[kind] = (counts[kind] ?? 0) + 1;
  return {
    schemaVersion: 1,
    kind: "document-harness.doc-garden-report",
    checkedAt: new Date(now).toISOString(),
    documents: files.length,
    maxAgeDays,
    stalledDays,
    counts,
    findings: findings.sort((left, right) => left.kind.localeCompare(right.kind) || left.path.localeCompare(right.path)),
  };
}

function main(argv) {
  const value = (name, fallback) => {
    const index = argv.indexOf(name);
    return index >= 0 ? argv[index + 1] : fallback;
  };
  if (argv.includes("--help") || argv.includes("-h")) {
    process.stdout.write("Usage: ./docs/bin/doc-garden [--max-age-days 180] [--stalled-days 30] [--json] [--strict]\n");
    return 0;
  }
  const report = garden({
    root: path.resolve(value("--root", DEFAULT_ROOT)),
    maxAgeDays: Number.parseInt(value("--max-age-days", "180"), 10),
    stalledDays: Number.parseInt(value("--stalled-days", "30"), 10),
  });
  if (argv.includes("--json")) {
    process.stdout.write(`${JSON.stringify(report, null, 2)}\n`);
  } else {
    for (const finding of report.findings) process.stdout.write(`${finding.kind}\t${finding.path}\t${finding.message}\n`);
    process.stdout.write(`doc-garden: ${report.documents} document(s), ${report.findings.length} finding(s).\n`);
  }
  return argv.includes("--strict") && report.findings.length > 0 ? 1 : 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
