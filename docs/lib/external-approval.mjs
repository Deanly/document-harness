#!/usr/bin/env node
// Optional bridge between repository approval/decision receipts and an external
// orchestrator approval ledger. Without `orchestrator.external_approval.verify_command`
// in document-harness.yaml the behavior is unchanged: receipts stay
// self-contained and an `externalAuthority` block is shape-checked only. When a
// command is configured, every in-scope human receipt must carry an
// `externalAuthority` reference that the command confirms; a missing reference,
// an unavailable command, a timeout, or any mismatch fails closed.

import { spawnSync } from "node:child_process";
import { lstatSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { loadHarnessProfile } from "./harness-profile.mjs";

export const EXTERNAL_AUTHORITY_FIELDS = Object.freeze(["system", "approvalId", "decidedAt", "decider", "sourceDigest"]);
const DIGEST_RE = /^sha256:[a-f0-9]{64}$/;
const SYSTEM_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const ID_RE = /^[A-Za-z0-9][A-Za-z0-9._:/@+-]{0,255}$/;
const MAX_RESPONSE_BYTES = 64 * 1024;

function fail(message) {
  const error = new Error(message);
  error.code = "EXTERNAL_APPROVAL_INVALID";
  throw error;
}

export function externalAuthorityShapeErrors(value) {
  const errors = [];
  if (!value || typeof value !== "object" || Array.isArray(value)) return ["externalAuthority must be an object"];
  for (const key of Object.keys(value)) {
    if (!EXTERNAL_AUTHORITY_FIELDS.includes(key)) errors.push(`externalAuthority.${key} is not allowed`);
  }
  if (typeof value.system !== "string" || !SYSTEM_RE.test(value.system)) errors.push("externalAuthority.system must be a lowercase identifier");
  if (typeof value.approvalId !== "string" || !ID_RE.test(value.approvalId)) errors.push("externalAuthority.approvalId must be a safe identifier");
  if (typeof value.decidedAt !== "string" || Number.isNaN(Date.parse(value.decidedAt))) errors.push("externalAuthority.decidedAt must be RFC3339");
  if (typeof value.decider !== "string" || value.decider.trim() === "") errors.push("externalAuthority.decider must be non-empty");
  if (typeof value.sourceDigest !== "string" || !DIGEST_RE.test(value.sourceDigest)) errors.push("externalAuthority.sourceDigest must be sha256:<64 hex>");
  return errors;
}

// The approved subject bytes a receipt binds; the external sourceDigest must
// name the same bytes so the orchestrator ledger and repository agree on what
// was approved.
export function receiptSubjectDigest(receipt) {
  for (const key of ["effectiveSha256", "documentSha256", "subjectSha256"]) {
    if (typeof receipt?.[key] === "string" && /^[a-f0-9]{64}$/.test(receipt[key])) return `sha256:${receipt[key]}`;
  }
  return null;
}

export function receiptKindOf(receipt) {
  if (typeof receipt?.kind === "string") return receipt.kind;
  if (typeof receipt?.decisionId === "string" && typeof receipt?.candidateId === "string") {
    return /^I[0-9]{4}$/.test(receipt.candidateId) ? "initiative-activation" : "human-policy-decision";
  }
  return "unknown";
}

function isHumanDecisionReceipt(receipt) {
  return Boolean(receipt && typeof receipt === "object" && receipt.decidedBy && typeof receipt.decidedAt === "string"
    && ["human", "human_delegated_system"].includes(receipt.decidedBy.actorKind));
}

function runVerifier(repoRoot, config, request) {
  const [command, ...args] = config.verifyCommand;
  const result = spawnSync(command, args, {
    cwd: repoRoot,
    input: `${JSON.stringify(request)}\n`,
    encoding: "utf8",
    timeout: config.timeoutSeconds * 1000,
    maxBuffer: MAX_RESPONSE_BYTES,
    env: { ...process.env, DOCUMENT_HARNESS_EXTERNAL_APPROVAL_REQUEST: "1" },
  });
  if (result.error) {
    fail(`external approval verifier could not run (${result.error.code ?? result.error.message}) for ${request.receiptRef}`);
  }
  if (result.status !== 0) {
    fail(`external approval verifier exited ${result.status ?? "by signal"} for ${request.receiptRef}`);
  }
  let response;
  try {
    response = JSON.parse(result.stdout);
  } catch {
    fail(`external approval verifier returned non-JSON output for ${request.receiptRef}`);
  }
  return response;
}

export function verifyExternalAuthority({ repoRoot, receipt, receiptRef, subjectId = null, profile = null }) {
  const resolvedProfile = profile ?? loadHarnessProfile(repoRoot);
  const config = resolvedProfile.orchestrator.externalApproval;
  const reference = receipt?.externalAuthority;

  if (reference !== undefined) {
    const errors = externalAuthorityShapeErrors(reference);
    if (errors.length) fail(`${receiptRef}: ${errors.join("; ")}`);
    const expectedDigest = receiptSubjectDigest(receipt);
    if (expectedDigest && reference.sourceDigest !== expectedDigest) {
      fail(`${receiptRef}: externalAuthority.sourceDigest does not bind the receipt's approved bytes`);
    }
    if (typeof receipt.decidedBy?.identifier === "string" && reference.decider !== receipt.decidedBy.identifier) {
      fail(`${receiptRef}: externalAuthority.decider must equal decidedBy.identifier`);
    }
  }

  if (!config.enabled) return { status: "not-configured", receiptRef };

  if (config.enforceFrom && typeof receipt?.decidedAt === "string"
    && Date.parse(receipt.decidedAt) < Date.parse(config.enforceFrom) && reference === undefined) {
    return { status: "grandfathered", receiptRef };
  }
  if (reference === undefined) {
    fail(`${receiptRef}: external approval ledger ${config.system} is configured but the receipt has no externalAuthority`);
  }
  if (reference.system !== config.system) {
    fail(`${receiptRef}: externalAuthority.system ${reference.system} does not match configured orchestrator ${config.system}`);
  }

  const request = {
    schemaVersion: 1,
    kind: "document-harness.external-approval-check",
    system: reference.system,
    approvalId: reference.approvalId,
    decidedAt: reference.decidedAt,
    decider: reference.decider,
    sourceDigest: reference.sourceDigest,
    receiptRef,
    receiptKind: receiptKindOf(receipt),
    subjectId,
  };
  const response = runVerifier(repoRoot, config, request);
  if (response?.schemaVersion !== 1 || response.status !== "confirmed") {
    fail(`${receiptRef}: external approval ${reference.approvalId} is not confirmed by ${config.system} (status=${response?.status ?? "missing"})`);
  }
  for (const key of ["approvalId", "decider", "sourceDigest"]) {
    if (response[key] !== reference[key]) fail(`${receiptRef}: external approval ledger ${key} does not match the receipt`);
  }
  if (Date.parse(response.decidedAt) !== Date.parse(reference.decidedAt)) {
    fail(`${receiptRef}: external approval ledger decidedAt does not match the receipt`);
  }
  return { status: "confirmed", receiptRef, system: config.system, approvalId: reference.approvalId };
}

// --- repository scan (validator entrypoint) ---------------------------------

const SCAN_ROOTS = ["docs"];
const SKIP_DIRS = new Set(["_templates", "schemas", "releases", "node_modules", "examples"]);

function collectJson(root, relative, output) {
  const absolute = path.join(root, relative);
  let entries;
  try {
    entries = readdirSync(absolute, { withFileTypes: true });
  } catch {
    return;
  }
  for (const entry of entries) {
    const child = relative ? `${relative}/${entry.name}` : entry.name;
    if (entry.isSymbolicLink()) continue;
    if (entry.isDirectory()) {
      if (!SKIP_DIRS.has(entry.name)) collectJson(root, child, output);
    } else if (entry.isFile() && entry.name.endsWith(".json")) {
      output.push(child);
    }
  }
}

export function scanReceipts(repoRoot, targets = null) {
  const root = realpathSync(repoRoot);
  const profile = loadHarnessProfile(root);
  const candidates = [];
  if (targets && targets.length) {
    candidates.push(...targets);
  } else {
    for (const scanRoot of SCAN_ROOTS) collectJson(root, scanRoot, candidates);
  }
  const results = [];
  for (const receiptRef of candidates.sort()) {
    const absolute = path.resolve(root, receiptRef);
    const relative = path.relative(root, absolute).split(path.sep).join("/");
    try {
      if (relative.startsWith("..") || lstatSync(absolute).isSymbolicLink()) fail(`${receiptRef}: must be a repository regular file`);
      let receipt;
      try {
        receipt = JSON.parse(readFileSync(absolute, "utf8"));
      } catch {
        if (targets && targets.length) fail(`${relative}: not valid JSON`);
        continue;
      }
      if (!isHumanDecisionReceipt(receipt) && receipt?.externalAuthority === undefined) continue;
      const outcome = verifyExternalAuthority({ repoRoot: root, receipt, receiptRef: relative, subjectId: receipt.candidateId ?? receipt.subjectId ?? null, profile });
      results.push({ path: relative, ...outcome });
    } catch (error) {
      results.push({ path: relative, status: "failed", error: error.message });
    }
  }
  return { profile, results };
}

function main(argv) {
  let root = process.cwd();
  const targets = [];
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--root") root = argv[++index];
    else if (argv[index] === "--all") continue;
    else targets.push(argv[index]);
  }
  const { profile, results } = scanReceipts(root, targets);
  const failed = results.filter((result) => result.status === "failed");
  for (const result of failed) process.stderr.write(`error: ${result.error}\n`);
  if (failed.length) {
    process.exitCode = 1;
    return;
  }
  const mode = profile.orchestrator.externalApproval.enabled
    ? `confirmed against ${profile.orchestrator.externalApproval.system}`
    : "shape-checked (no external approval ledger configured)";
  process.stdout.write(`Validated ${results.length} human receipt(s); external authority ${mode}.\n`);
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
