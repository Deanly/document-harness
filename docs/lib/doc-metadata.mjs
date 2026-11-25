#!/usr/bin/env node
// Checks document date metadata consistency across docs/**/*.md:
//   1. frontmatter `created`/`updated` equal the first-screen `- Created:` /
//      `- Updated:` bullets when both are present;
//   2. dates are YYYY-MM-DD and `updated` is not earlier than `created`;
//   3. outside docs/design/ (whose bytes are fenced by authority receipts and
//      governed by validate-domain-design.sh), the newest `## Change Log` entry
//      is not later than `updated`.
// Templates (docs/_templates/) keep date placeholders and are skipped.

import { readFileSync, readdirSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const SKIP_PREFIXES = ["docs/_templates/", "docs/releases/"];

function walk(root, relative, output) {
  for (const entry of readdirSync(path.join(root, relative), { withFileTypes: true })) {
    const child = `${relative}/${entry.name}`;
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules") walk(root, child, output);
    } else if (entry.isFile() && entry.name.endsWith(".md")) {
      output.push(child);
    }
  }
  return output;
}

function clean(value) {
  return value.trim().replace(/^["']|["']$/g, "");
}

export function checkDocument(relativePath, text) {
  const errors = [];
  if (!text.startsWith("---\n")) return errors;
  const end = text.indexOf("\n---\n", 4);
  if (end < 0) return errors;
  const frontmatter = text.slice(4, end);
  const body = text.slice(end + 5);
  const values = {};
  for (const [key, label] of [["created", "Created"], ["updated", "Updated"]]) {
    const fm = frontmatter.match(new RegExp(`^${key}:[ \\t]*(.*)$`, "m"));
    const bullet = body.match(new RegExp(`^- ${label}:[ \\t]*(.*)$`, "m"));
    const fmValue = fm ? clean(fm[1]) : null;
    const bulletValue = bullet ? clean(bullet[1]) : null;
    if (fmValue && !DATE_RE.test(fmValue)) errors.push(`${relativePath}: frontmatter ${key} must be YYYY-MM-DD: ${fmValue}`);
    if (fmValue !== null && bulletValue !== null && fmValue !== bulletValue) {
      errors.push(`${relativePath}: frontmatter ${key} (${fmValue}) does not match first-screen ${label} (${bulletValue})`);
    }
    values[key] = fmValue;
  }
  if (values.created && values.updated && DATE_RE.test(values.created) && DATE_RE.test(values.updated) && values.updated < values.created) {
    errors.push(`${relativePath}: updated ${values.updated} is earlier than created ${values.created}`);
  }
  if (!relativePath.startsWith("docs/design/") && values.updated && DATE_RE.test(values.updated)) {
    const changeLog = body.split(/^## Change Log\s*$/m)[1];
    if (changeLog) {
      const dates = [...changeLog.matchAll(/^- (\d{4}-\d{2}-\d{2}):/gm)].map((match) => match[1]).sort();
      const newest = dates.at(-1);
      if (newest && newest > values.updated) {
        errors.push(`${relativePath}: newest Change Log entry ${newest} is later than updated ${values.updated}`);
      }
    }
  }
  return errors;
}

export function checkRepository(repoRoot, targets = null) {
  const root = realpathSync(repoRoot);
  const files = targets && targets.length
    ? targets.map((target) => path.relative(root, path.resolve(root, target)).split(path.sep).join("/"))
    : walk(root, "docs", []);
  const errors = [];
  let checked = 0;
  for (const relativePath of files.sort()) {
    if (SKIP_PREFIXES.some((prefix) => relativePath.startsWith(prefix))) continue;
    checked += 1;
    errors.push(...checkDocument(relativePath, readFileSync(path.join(root, relativePath), "utf8")));
  }
  return { checked, errors };
}

function main(argv) {
  let root = process.cwd();
  const targets = [];
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--root") root = argv[++index];
    else if (argv[index] !== "--all") targets.push(argv[index]);
  }
  const { checked, errors } = checkRepository(root, targets);
  for (const message of errors) process.stderr.write(`error: ${message}\n`);
  if (errors.length) process.exitCode = 1;
  else process.stdout.write(`Validated date metadata for ${checked} document(s).\n`);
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
