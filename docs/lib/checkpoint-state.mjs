#!/usr/bin/env node
// Machine-readable projection of an execution checkpoint.
//
//   ./docs/bin/checkpoint-state <checkpoint.md> [...]
//   ./docs/bin/checkpoint-state --all
//
// The checkpoint markdown stays the single source: its frontmatter carries the
// machine state and its body carries the prose plan (Progress, Surprises And
// Discoveries, Decision Log, Outcomes And Retrospective). This command prints
// that state as JSON so tools and orchestrators never parse prose, and no
// second state file has to be kept in sync.

import { createHash } from "node:crypto";
import { existsSync, readdirSync, readFileSync, statSync } from "node:fs";
import path from "node:path";
import process from "node:process";
import { fileURLToPath } from "node:url";
import { parseProfileYaml } from "./harness-profile.mjs";

const SCRIPT_DIR = path.dirname(fileURLToPath(import.meta.url));
const DEFAULT_ROOT = path.resolve(SCRIPT_DIR, "..", "..");
export const PROSE_SECTIONS = Object.freeze(["Progress", "Surprises And Discoveries", "Decision Log", "Outcomes And Retrospective"]);

function splitFrontmatter(text) {
  const match = text.match(/^---\n([\s\S]*?)\n---\n?([\s\S]*)$/);
  if (!match) throw new Error("checkpoint has no YAML frontmatter");
  return { frontmatter: match[1], body: match[2] };
}

function section(body, title) {
  const lines = body.split("\n");
  const start = lines.findIndex((line) => line.trim() === `## ${title}`);
  if (start < 0) return null;
  let end = lines.findIndex((line, index) => index > start && /^## /.test(line));
  if (end < 0) end = lines.length;
  return lines.slice(start + 1, end).join("\n").trim();
}

function progress(text) {
  if (text === null) return null;
  const items = [...text.matchAll(/^- \[( |x|X)\] (.+)$/gm)].map((match) => ({ done: match[1] !== " ", text: match[2].trim() }));
  return { total: items.length, done: items.filter(({ done }) => done).length, items };
}

export function projectCheckpoint(file, root = DEFAULT_ROOT) {
  const bytes = readFileSync(file);
  const { frontmatter, body } = splitFrontmatter(bytes.toString("utf8"));
  const state = parseProfileYaml(frontmatter, path.relative(root, file));
  if (state.type !== "execution-checkpoint") throw new Error("frontmatter type must be execution-checkpoint");
  const prose = Object.fromEntries(PROSE_SECTIONS.map((title) => [title, section(body, title)]));
  return {
    schemaVersion: 1,
    kind: "document-harness.checkpoint-state",
    path: path.relative(root, file).split(path.sep).join("/"),
    checkpointSha256: createHash("sha256").update(bytes).digest("hex"),
    state,
    progress: progress(prose.Progress),
    proseSections: Object.fromEntries(Object.entries(prose).map(([title, text]) => [title, text !== null])),
  };
}

function allCheckpoints(root) {
  const base = path.join(root, "docs", "checkpoints");
  if (!existsSync(base)) return [];
  const files = [];
  const visit = (directory) => {
    for (const entry of readdirSync(directory).sort()) {
      const candidate = path.join(directory, entry);
      if (statSync(candidate).isDirectory()) visit(candidate);
      else if (entry.endsWith(".md") && entry !== "README.md") files.push(candidate);
    }
  };
  visit(base);
  return files;
}

function main(argv) {
  const rootIndex = argv.indexOf("--root");
  const root = path.resolve(rootIndex >= 0 ? argv[rootIndex + 1] : DEFAULT_ROOT);
  const targets = argv.filter((value, index) => !value.startsWith("--") && argv[index - 1] !== "--root");
  const files = argv.includes("--all") ? allCheckpoints(root) : targets.map((target) => path.resolve(target));
  if (files.length === 0 && !argv.includes("--all")) {
    process.stderr.write("usage: checkpoint-state <checkpoint.md> [...] | --all\n");
    return 2;
  }
  const checkpoints = [];
  for (const file of files) {
    try {
      checkpoints.push(projectCheckpoint(file, root));
    } catch (error) {
      process.stderr.write(`error: ${path.relative(root, file)}: ${error.message}\n`);
      return 1;
    }
  }
  process.stdout.write(`${JSON.stringify(files.length === 1 && !argv.includes("--all") ? checkpoints[0] : { schemaVersion: 1, kind: "document-harness.checkpoint-state-list", checkpoints }, null, 2)}\n`);
  return 0;
}

if (process.argv[1] && path.resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  process.exitCode = main(process.argv.slice(2));
}
