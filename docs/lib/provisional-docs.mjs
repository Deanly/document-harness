#!/usr/bin/env node
// Provisional (origin-free) numbered document issuance.
//
// When document-harness.yaml declares `orchestrator.numbering.mode: provisional`,
// project/task/qa documents may be issued on any working branch with a temporary
// ID (`TMP-<P|T|QA>-<8 hex>`) under docs/provisional/. At integration time
// `finalize` assigns the next canonical number from the integration branch,
// moves the files, rewrites every reference, rebinds checkpoint fences, and
// writes a finalization receipt. `check` detects malformed or duplicate
// temporary IDs, dangling references, and duplicate canonical numbers that two
// branches may have finalized independently. The default serial-main issuance
// (issue-doc-bridge.sh) is unchanged.

import { createHash } from "node:crypto";
import { execFileSync } from "node:child_process";
import {
  existsSync,
  lstatSync,
  mkdirSync,
  readFileSync,
  readdirSync,
  realpathSync,
  renameSync,
  writeFileSync,
} from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadHarnessProfile } from "./harness-profile.mjs";

export const PROVISIONAL_ROOT = "docs/provisional";
export const TEMP_ID_RE = /^TMP-(P|T|QA)-[0-9a-f]{8}$/;
const TEMP_ID_TOKEN_RE = /TMP-(?:P|T|QA)-[0-9a-f]{8}/g;
const KINDS = Object.freeze({
  P: { kind: "project", dir: "projects", prefix: "P", order: 0 },
  T: { kind: "task", dir: "tasks", prefix: "T", order: 1 },
  QA: { kind: "qa", dir: "qa", prefix: "QA", order: 2 },
});
const CANONICAL_DIRS = Object.freeze({ I: "initiatives", P: "projects", T: "tasks", QA: "qa" });
const REWRITE_EXTENSIONS = new Set([".md", ".json", ".yaml", ".yml"]);
const RECEIPT_DIR = "docs/receipts/document-provisional";

function fail(message) {
  const error = new Error(message);
  error.code = "PROVISIONAL_DOCS_INVALID";
  throw error;
}

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

function listFiles(root, relative, predicate, output = []) {
  const absolute = path.join(root, relative);
  if (!existsSync(absolute)) return output;
  for (const entry of readdirSync(absolute, { withFileTypes: true })) {
    const child = `${relative}/${entry.name}`;
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (entry.name !== "node_modules" && entry.name !== ".git") listFiles(root, child, predicate, output);
    } else if (entry.isFile() && predicate(child)) {
      output.push(child);
    }
  }
  return output;
}

function frontmatterScalar(text, key) {
  const lines = text.split(/\r?\n/);
  if (lines[0] !== "---") return null;
  for (let index = 1; index < lines.length && lines[index] !== "---"; index += 1) {
    const match = lines[index].match(/^([A-Za-z_][A-Za-z0-9_]*):\s*(.*)$/);
    if (match && match[1] === key) return match[2].trim().replace(/^["']|["']$/g, "");
  }
  return null;
}

function setFrontmatterScalar(text, key, value, afterKey = null) {
  const pattern = new RegExp(`^${key}:.*$`, "m");
  if (pattern.test(text)) return text.replace(pattern, `${key}: ${value}`);
  if (afterKey) {
    const anchor = new RegExp(`^(${afterKey}:.*)$`, "m");
    if (anchor.test(text)) return text.replace(anchor, `$1\n${key}: ${value}`);
  }
  return text.replace(/^---\n/, `---\n${key}: ${value}\n`);
}

function setBullet(text, label, value) {
  const pattern = new RegExp(`^- ${label}:.*$`, "m");
  return pattern.test(text) ? text.replace(pattern, `- ${label}: ${value}`) : text;
}

export function provisionalDocuments(repoRoot) {
  const root = realpathSync(repoRoot);
  const documents = [];
  for (const spec of Object.values(KINDS)) {
    const relativeDir = `${PROVISIONAL_ROOT}/${spec.dir}`;
    for (const relative of listFiles(root, relativeDir, (file) => file.endsWith(".md"))) {
      const name = path.basename(relative);
      const match = name.match(/^(TMP-(?:P|T|QA)-[0-9a-f]{8})-(.+)\.md$/);
      const text = readFileSync(path.join(root, relative), "utf8");
      documents.push({
        relativePath: relative,
        fileTempId: match ? match[1] : null,
        slug: match ? match[2] : null,
        docId: frontmatterScalar(text, "doc_id"),
        type: frontmatterScalar(text, "type"),
        created: frontmatterScalar(text, "created") ?? "",
        spec,
        text,
      });
    }
  }
  return documents;
}

function canonicalNumbers(root, prefix) {
  const dir = path.join(root, "docs", CANONICAL_DIRS[prefix]);
  if (!existsSync(dir)) return [];
  const pattern = new RegExp(`^${prefix}([0-9]{4})-.+\\.md$`);
  return readdirSync(dir)
    .map((name) => name.match(pattern))
    .filter(Boolean)
    .map((match) => ({ number: Number(match[1]), name: match[0] }));
}

function rewriteCandidates(root) {
  return listFiles(root, "docs", (file) => REWRITE_EXTENSIONS.has(path.extname(file)))
    .filter((file) => !file.startsWith("docs/_templates/") && !file.startsWith("docs/examples/") && !file.startsWith("docs/releases/"));
}

export function checkProvisional(repoRoot, { requireFinal = false } = {}) {
  const root = realpathSync(repoRoot);
  const profile = loadHarnessProfile(root);
  const errors = [];
  const documents = provisionalDocuments(root);
  const seen = new Map();

  if (documents.length && profile.orchestrator.numbering.mode !== "provisional") {
    errors.push(`${PROVISIONAL_ROOT} contains ${documents.length} document(s) but orchestrator.numbering.mode is ${profile.orchestrator.numbering.mode}; enable provisional numbering or issue through issue-doc-bridge.sh`);
  }
  if (requireFinal && documents.length) {
    errors.push(`integration requires finalized numbers; run issue-doc-bridge.sh finalize-provisional for: ${documents.map((doc) => doc.relativePath).join(", ")}`);
  }
  for (const doc of documents) {
    if (!doc.fileTempId) {
      errors.push(`${doc.relativePath} must be named TMP-<P|T|QA>-<8 hex>-<slug>.md`);
      continue;
    }
    if (doc.docId !== doc.fileTempId) errors.push(`${doc.relativePath} doc_id ${doc.docId ?? "<missing>"} must equal its temporary ID ${doc.fileTempId}`);
    const expectedPrefix = doc.fileTempId.split("-")[1];
    if (KINDS[expectedPrefix] !== doc.spec) errors.push(`${doc.relativePath} temporary ID kind does not match its directory`);
    if (doc.type !== doc.spec.kind) errors.push(`${doc.relativePath} type must be ${doc.spec.kind}`);
    if (seen.has(doc.fileTempId)) errors.push(`duplicate temporary ID ${doc.fileTempId}: ${seen.get(doc.fileTempId)} and ${doc.relativePath}`);
    else seen.set(doc.fileTempId, doc.relativePath);
  }

  for (const file of rewriteCandidates(root)) {
    // Finalization provenance (receipts and the finalized provisional_id field)
    // legitimately keeps the retired temporary ID.
    if (file.startsWith(`${RECEIPT_DIR}/`)) continue;
    const text = readFileSync(path.join(root, file), "utf8").replace(/^provisional_id:.*$/m, "");
    for (const token of new Set(text.match(TEMP_ID_TOKEN_RE) ?? [])) {
      if (!seen.has(token)) errors.push(`${file} references unknown or already-finalized temporary ID ${token}`);
    }
  }

  for (const prefix of Object.keys(CANONICAL_DIRS)) {
    const counts = new Map();
    for (const { number, name } of canonicalNumbers(root, prefix)) {
      counts.set(number, [...(counts.get(number) ?? []), name]);
    }
    for (const [number, names] of counts) {
      if (names.length > 1) {
        errors.push(`duplicate canonical number ${prefix}${String(number).padStart(4, "0")}: ${names.join(", ")} (two branches finalized the same number; re-finalize one of them)`);
      }
    }
  }

  const receiptRoot = path.join(root, RECEIPT_DIR);
  if (existsSync(receiptRoot)) {
    for (const name of readdirSync(receiptRoot).filter((entry) => entry.endsWith(".json")).sort()) {
      const relative = `${RECEIPT_DIR}/${name}`;
      let receipt;
      try {
        receipt = JSON.parse(readFileSync(path.join(receiptRoot, name), "utf8"));
      } catch {
        errors.push(`${relative} is not valid JSON`);
        continue;
      }
      if (receipt?.schemaVersion !== 1 || receipt.receiptKind !== "provisional-finalization"
        || !TEMP_ID_RE.test(receipt.provisionalId ?? "") || !/^(P|T|QA)[0-9]{4}$/.test(receipt.documentId ?? "")) {
        errors.push(`${relative} is not a valid provisional-finalization receipt`);
        continue;
      }
      const documentPath = path.join(root, receipt.documentPath ?? "");
      if (!receipt.documentPath || !existsSync(documentPath)) {
        errors.push(`${relative} documentPath does not exist: ${receipt.documentPath}`);
        continue;
      }
      const text = readFileSync(documentPath, "utf8");
      if (frontmatterScalar(text, "doc_id") !== receipt.documentId) errors.push(`${relative} documentId does not match ${receipt.documentPath}`);
      if (frontmatterScalar(text, "provisional_id") !== receipt.provisionalId) errors.push(`${receipt.documentPath} provisional_id does not match ${relative}`);
      if (frontmatterScalar(text, "document_issuance_receipt") !== relative) errors.push(`${receipt.documentPath} does not point back to ${relative}`);
    }
  }
  return { documents, errors };
}

function gitHead(root) {
  try {
    return execFileSync("git", ["-C", root, "rev-parse", "HEAD"], { encoding: "utf8", stdio: ["ignore", "pipe", "ignore"] }).trim();
  } catch {
    return "UNBORN";
  }
}

export function finalizeProvisional(repoRoot, { dryRun = false, now = new Date() } = {}) {
  const root = realpathSync(repoRoot);
  const { documents, errors } = checkProvisional(root);
  const blocking = errors.filter((message) => !message.startsWith("duplicate canonical number"));
  if (blocking.length) fail(`provisional documents are not consistent:\n- ${blocking.join("\n- ")}`);
  if (errors.length) fail(`resolve duplicate canonical numbers before finalizing:\n- ${errors.join("\n- ")}`);
  if (!documents.length) return { finalized: [] };

  const baseRef = gitHead(root);
  const next = {};
  for (const prefix of Object.keys(KINDS)) {
    next[prefix] = Math.max(0, ...canonicalNumbers(root, prefix).map(({ number }) => number)) + 1;
  }
  const ordered = [...documents].sort((left, right) => left.spec.order - right.spec.order
    || left.created.localeCompare(right.created) || left.fileTempId.localeCompare(right.fileTempId));
  const plan = ordered.map((doc) => {
    const prefix = doc.spec.prefix;
    const number = next[prefix];
    next[prefix] += 1;
    if (number > 9999) fail(`no ${prefix} number left for ${doc.fileTempId}`);
    const documentId = `${prefix}${String(number).padStart(4, "0")}`;
    const targetPath = `docs/${doc.spec.dir}/${documentId}-${doc.slug}.md`;
    if (existsSync(path.join(root, targetPath))) fail(`finalization target already exists: ${targetPath}`);
    return { ...doc, documentId, targetPath, receiptPath: `${RECEIPT_DIR}/${documentId}-from-${doc.fileTempId.split("-").pop()}.json` };
  });

  // Checkpoint files/directories named after a temporary task ID move too.
  const moves = [];
  for (const item of plan) {
    moves.push({ from: item.relativePath, to: item.targetPath });
    for (const suffix of ["-execution.md", ""]) {
      const from = `docs/checkpoints/${item.fileTempId}${suffix}`;
      if (existsSync(path.join(root, from))) moves.push({ from, to: `docs/checkpoints/${item.documentId}${suffix}` });
    }
  }
  if (dryRun) return { finalized: plan.map(({ fileTempId, documentId, targetPath }) => ({ provisionalId: fileTempId, documentId, documentPath: targetPath })), moves, baseRef, dryRun: true };

  const replacements = plan.flatMap((item) => [
    [item.relativePath, item.targetPath],
    [item.fileTempId, item.documentId],
  ]);
  for (const move of moves) {
    mkdirSync(path.dirname(path.join(root, move.to)), { recursive: true });
    renameSync(path.join(root, move.from), path.join(root, move.to));
  }
  for (const file of rewriteCandidates(root)) {
    if (file.startsWith(`${RECEIPT_DIR}/`)) continue;
    const absolute = path.join(root, file);
    if (lstatSync(absolute).isSymbolicLink()) continue;
    const original = readFileSync(absolute, "utf8");
    let updated = original;
    for (const [from, to] of replacements) updated = updated.split(from).join(to);
    if (updated !== original) writeFileSync(absolute, updated);
  }

  const finalizedAt = now.toISOString().replace(/\.\d{3}Z$/, "Z");
  for (const item of plan) {
    const absolute = path.join(root, item.targetPath);
    let text = readFileSync(absolute, "utf8");
    text = setFrontmatterScalar(text, "provisional_id", item.fileTempId, "doc_id");
    text = setFrontmatterScalar(text, "document_issuance_ref", baseRef);
    text = setFrontmatterScalar(text, "document_bridge_ref", "not-applicable");
    text = setFrontmatterScalar(text, "document_issuance_receipt", item.receiptPath);
    text = setBullet(text, "Document Issuance Ref", baseRef);
    text = setBullet(text, "Document Bridge Ref", "not-applicable");
    text = setBullet(text, "Document Issuance Receipt", item.receiptPath);
    writeFileSync(absolute, text);
    mkdirSync(path.join(root, RECEIPT_DIR), { recursive: true });
    writeFileSync(path.join(root, item.receiptPath), `${JSON.stringify({
      schemaVersion: 1,
      receiptKind: "provisional-finalization",
      provisionalId: item.fileTempId,
      documentId: item.documentId,
      documentPath: item.targetPath,
      provisionalPath: item.relativePath,
      finalizationBaseRef: baseRef,
      finalizedAt,
    }, null, 2)}\n`);
  }

  // Task bytes changed (doc_id, refs, issuance fields): rebind working-tree
  // checkpoint fences mechanically so they mirror the finalized task.
  const rebound = [];
  for (const item of plan.filter((entry) => entry.spec.prefix === "T")) {
    const taskBytes = readFileSync(path.join(root, item.targetPath));
    for (const checkpoint of listFiles(root, "docs/checkpoints", (file) => file.endsWith(".md"))) {
      const absolute = path.join(root, checkpoint);
      const text = readFileSync(absolute, "utf8");
      if (frontmatterScalar(text, "task_id") !== item.documentId) continue;
      const updated = text
        .replace(/^source_hash:.*$/m, `source_hash: "${sha256(taskBytes)}"`)
        .replace(/^source_revision:.*$/m, "source_revision: working-tree");
      if (updated !== text) {
        writeFileSync(absolute, updated);
        rebound.push(checkpoint);
      }
    }
  }
  const after = checkProvisional(root);
  if (after.errors.length) fail(`finalization left inconsistencies:\n- ${after.errors.join("\n- ")}`);
  return {
    finalized: plan.map(({ fileTempId, documentId, targetPath, receiptPath }) => ({ provisionalId: fileTempId, documentId, documentPath: targetPath, receiptPath })),
    moves,
    rebound,
    baseRef,
  };
}

function main(argv) {
  let root = process.cwd();
  const flags = new Set();
  let command = null;
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--root") root = argv[++index];
    else if (argv[index].startsWith("--")) flags.add(argv[index]);
    else if (!command) command = argv[index];
    else fail(`unexpected argument: ${argv[index]}`);
  }
  if (command === "check") {
    const { documents, errors } = checkProvisional(root, { requireFinal: flags.has("--require-final") });
    for (const message of errors) process.stderr.write(`error: ${message}\n`);
    if (errors.length) process.exitCode = 1;
    else process.stdout.write(`Validated ${documents.length} provisional document(s) and canonical number uniqueness.\n`);
  } else if (command === "finalize") {
    const result = finalizeProvisional(root, { dryRun: flags.has("--dry-run") });
    process.stdout.write(`${JSON.stringify(result, null, 2)}\n`);
  } else {
    fail("usage: provisional-docs.mjs [--root <repository>] <check [--require-final]|finalize [--dry-run]>");
  }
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
  try {
    main(process.argv.slice(2));
  } catch (error) {
    process.stderr.write(`error: ${error.message}\n`);
    process.exitCode = 1;
  }
}
