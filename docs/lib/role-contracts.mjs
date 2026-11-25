#!/usr/bin/env node
// Validates machine-readable harness role contracts (docs/_templates/roles/*.json)
// against docs/schemas/role-contract.schema.json rules, the context packet
// index, and the installed file set. Orchestrator binding examples under
// docs/examples/orchestrator-roles/ are shape-checked as append-style worker
// guidance (name/kind/summary/mode/projectInstructions/blocks).

import { existsSync, readFileSync, readdirSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

const ROLE_ID_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const LANES = new Set(["semantic", "governance-record", "verification", "coordination", "delivery"]);
const ALLOWED_KEYS = new Set(["$schema", "schemaVersion", "kind", "roleId", "title", "summary", "authorityRank", "authorityLane", "may", "mayNot", "escalatesTo", "requiredReads", "contextPacket", "outputs", "standingApproval", "blocks"]);
const REQUIRED_KEYS = ["schemaVersion", "kind", "roleId", "title", "summary", "authorityRank", "authorityLane", "may", "mayNot", "escalatesTo", "requiredReads", "contextPacket", "outputs", "blocks"];
export const REQUIRED_ROLE_IDS = Object.freeze(["ai-domain-expert", "document-issuer", "closeout-owner"]);

function nonEmptyStrings(value) {
  return Array.isArray(value) && value.length > 0 && value.every((item) => typeof item === "string" && item.trim() !== "");
}

function validBlocks(value) {
  return Array.isArray(value) && value.length > 0 && value.every((block) => block && typeof block === "object"
    && Object.keys(block).every((key) => key === "title" || key === "text")
    && typeof block.title === "string" && block.title.trim() !== ""
    && typeof block.text === "string" && block.text.trim() !== "");
}

function contextPackets(root) {
  const file = path.join(root, "docs/_indexes/context-packets.yaml");
  if (!existsSync(file)) return new Set();
  return new Set([...readFileSync(file, "utf8").matchAll(/^  ([a-z0-9_]+):\s*$/gm)].map((match) => match[1]));
}

export function validateRoleContract(contract, { relativePath, root, packets }) {
  const errors = [];
  const fail = (message) => errors.push(`${relativePath}: ${message}`);
  if (!contract || typeof contract !== "object" || Array.isArray(contract)) return [`${relativePath}: must be a JSON object`];
  for (const key of Object.keys(contract)) if (!ALLOWED_KEYS.has(key)) fail(`unknown field ${key}`);
  for (const key of REQUIRED_KEYS) if (!(key in contract)) fail(`missing field ${key}`);
  if (contract.schemaVersion !== 1) fail("schemaVersion must be 1");
  if (contract.kind !== "document-harness.role-contract") fail("kind must be document-harness.role-contract");
  if (!ROLE_ID_RE.test(contract.roleId ?? "")) fail("roleId must be a lowercase identifier");
  if (path.basename(relativePath, ".json") !== contract.roleId) fail("file name must equal roleId");
  for (const key of ["title", "summary"]) if (typeof contract[key] !== "string" || contract[key].trim() === "") fail(`${key} must be non-empty`);
  if (!Number.isInteger(contract.authorityRank) || contract.authorityRank < 2) fail("authorityRank must be an integer >= 2 (1 is the human decision owner)");
  if (!LANES.has(contract.authorityLane)) fail(`authorityLane must be one of ${[...LANES].join(", ")}`);
  for (const key of ["may", "mayNot", "outputs"]) if (!nonEmptyStrings(contract[key])) fail(`${key} must be a non-empty string list`);
  if (contract.escalatesTo !== "human-decision-owner") fail("escalatesTo must be human-decision-owner");
  if (!nonEmptyStrings(contract.requiredReads)) {
    fail("requiredReads must be a non-empty string list");
  } else {
    for (const ref of contract.requiredReads) {
      if (!/^(docs\/|AGENTS\.md$|CLAUDE\.md$|document-harness\.yaml$)/.test(ref) || ref.includes("..")) fail(`requiredReads entry is not a safe harness path: ${ref}`);
      else if (ref !== "document-harness.yaml" && !existsSync(path.join(root, ref))) fail(`requiredReads entry does not exist: ${ref}`);
    }
  }
  if (typeof contract.contextPacket !== "string" || !packets.has(contract.contextPacket)) fail(`contextPacket ${contract.contextPacket} is not defined in docs/_indexes/context-packets.yaml`);
  if (contract.standingApproval !== undefined) {
    const standing = contract.standingApproval;
    if (!standing || typeof standing.required !== "boolean" || typeof standing.scope !== "string" || standing.scope.trim() === ""
      || Object.keys(standing).some((key) => key !== "required" && key !== "scope")) fail("standingApproval must be {required: boolean, scope: string}");
  }
  if (!validBlocks(contract.blocks)) fail("blocks must be a non-empty list of {title, text}");
  return errors;
}

export function validateWorkerGuidanceExample(example, relativePath) {
  const errors = [];
  const fail = (message) => errors.push(`${relativePath}: ${message}`);
  if (!example || typeof example !== "object" || Array.isArray(example)) return [`${relativePath}: must be a JSON object`];
  for (const key of ["name", "kind", "summary"]) if (typeof example[key] !== "string" || example[key].trim() === "") fail(`${key} must be non-empty`);
  if (!["append", "replace"].includes(example.mode)) fail("mode must be append or replace");
  if (typeof example.projectInstructions !== "boolean") fail("projectInstructions must be boolean");
  if (!validBlocks(example.blocks)) fail("blocks must be a non-empty list of {title, text}");
  return errors;
}

function readJson(root, relativePath, errors) {
  try {
    return JSON.parse(readFileSync(path.join(root, relativePath), "utf8"));
  } catch (error) {
    errors.push(`${relativePath}: invalid JSON (${error.message})`);
    return null;
  }
}

export function checkRoleContracts(repoRoot) {
  const root = realpathSync(repoRoot);
  const errors = [];
  const packets = contextPackets(root);
  const roleDir = "docs/_templates/roles";
  const roles = existsSync(path.join(root, roleDir))
    ? readdirSync(path.join(root, roleDir)).filter((name) => name.endsWith(".json")).sort()
    : [];
  const seen = new Set();
  for (const name of roles) {
    const relativePath = `${roleDir}/${name}`;
    const contract = readJson(root, relativePath, errors);
    if (!contract) continue;
    errors.push(...validateRoleContract(contract, { relativePath, root, packets }));
    seen.add(contract.roleId);
  }
  for (const roleId of REQUIRED_ROLE_IDS) if (!seen.has(roleId)) errors.push(`${roleDir}/${roleId}.json: required role contract is missing`);

  const exampleRoot = "docs/examples/orchestrator-roles";
  if (existsSync(path.join(root, exampleRoot))) {
    for (const binding of readdirSync(path.join(root, exampleRoot), { withFileTypes: true }).filter((entry) => entry.isDirectory())) {
      for (const name of readdirSync(path.join(root, exampleRoot, binding.name)).filter((file) => file.endsWith(".json")).sort()) {
        const relativePath = `${exampleRoot}/${binding.name}/${name}`;
        const example = readJson(root, relativePath, errors);
        if (example) errors.push(...validateWorkerGuidanceExample(example, relativePath));
        if (!seen.has(path.basename(name, ".json"))) errors.push(`${relativePath}: example must map to a role contract with the same file name`);
      }
    }
  }
  return { roles: [...seen].sort(), errors };
}

function main(argv) {
  let root = process.cwd();
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--root") root = argv[++index];
  }
  const { roles, errors } = checkRoleContracts(root);
  for (const message of errors) process.stderr.write(`error: ${message}\n`);
  if (errors.length) process.exitCode = 1;
  else process.stdout.write(`Validated ${roles.length} role contract(s): ${roles.join(", ")}.\n`);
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
