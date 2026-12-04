#!/usr/bin/env node
// Reads the human-owned `document-harness.yaml` adoption profile and resolves
// the optional external-orchestrator, execution-loop budget, and method-provider
// settings with conservative defaults. A missing profile or a missing section
// resolves to the standalone harness behavior, so existing installations do not
// change until a person opts in.

import { existsSync, lstatSync, readFileSync, realpathSync } from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";

export const PROFILE_FILE = "document-harness.yaml";

export const ORCHESTRATOR_OWNABLE_SURFACES = Object.freeze([
  "progress_state",
  "wbs_progress",
  "decision_log",
  "current_status",
  "budget",
]);

export const HARNESS_OWNED_SURFACES = Object.freeze([
  "goal",
  "scope",
  "acceptance",
  "domain_authority",
  "evidence",
  "governance",
]);

export const BUDGET_MODES = Object.freeze(["none", "advisory", "enforced"]);
export const NUMBERING_MODES = Object.freeze(["serial-main", "provisional"]);
export const CHECKPOINT_LAYOUTS = Object.freeze(["single", "per-assignment"]);
export const METHOD_ON_UNAVAILABLE = Object.freeze(["record-lower-grade", "block"]);
// Process tiers (docs/guide/process-tiers.md), weakest first. minimum_tier is
// the floor a person sets; work may always use a stricter tier.
export const PROCESS_TIERS = Object.freeze(["light", "standard", "governed"]);
// Classes docs/bin/harness-guard protects (docs/guide/enforcement-and-verification.md).
export const GUARD_CLASSES = Object.freeze(["domain", "approval_receipts", "enforcement"]);

const SURFACE_OWNERS = new Set(["harness", "orchestrator"]);
const SYSTEM_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;
const PROVIDER_RE = /^[a-z0-9][a-z0-9._-]{0,63}$/;

function fail(message) {
  const error = new Error(message);
  error.code = "HARNESS_PROFILE_INVALID";
  throw error;
}

function parseScalar(raw, label) {
  const value = raw.trim();
  if (value === "" ) return "";
  if (value === "[]") return [];
  if (value === "{}") return {};
  if ((value.startsWith('"') && value.endsWith('"') && value.length >= 2)
    || (value.startsWith("'") && value.endsWith("'") && value.length >= 2)) {
    return value.slice(1, -1);
  }
  if (/^\[.*\]$/.test(value)) {
    const inner = value.slice(1, -1).trim();
    return inner === "" ? [] : inner.split(",").map((item) => parseScalar(item, label));
  }
  if (value === "true") return true;
  if (value === "false") return false;
  if (value === "null" || value === "~") return null;
  if (/^-?[0-9]+$/.test(value)) return Number(value);
  return value;
}

function stripComment(line) {
  let quote = null;
  for (let index = 0; index < line.length; index += 1) {
    const char = line[index];
    if (quote) {
      if (char === quote) quote = null;
      continue;
    }
    if (char === '"' || char === "'") quote = char;
    else if (char === "#" && (index === 0 || /\s/.test(line[index - 1]))) return line.slice(0, index);
  }
  return line;
}

// Parses the restricted YAML subset used by document-harness.yaml: nested
// two-space mappings, scalar values, inline lists and block lists of scalars.
export function parseProfileYaml(text, label = PROFILE_FILE) {
  const root = {};
  const stack = [{ indent: -1, container: root, key: null }];
  const lines = text.split(/\r?\n/);
  for (let number = 0; number < lines.length; number += 1) {
    const withoutComment = stripComment(lines[number]).replace(/\s+$/, "");
    if (withoutComment.trim() === "") continue;
    if (withoutComment.includes("\t")) fail(`${label}:${number + 1} must indent with spaces`);
    const indent = withoutComment.length - withoutComment.trimStart().length;
    const content = withoutComment.trim();
    while (stack.length > 1 && indent <= stack[stack.length - 1].indent) stack.pop();
    const parent = stack[stack.length - 1];
    if (content.startsWith("- ") || content === "-") {
      if (!Array.isArray(parent.container)) {
        fail(`${label}:${number + 1} list item has no list parent`);
      }
      parent.container.push(parseScalar(content.slice(1), label));
      continue;
    }
    const match = content.match(/^([A-Za-z_][A-Za-z0-9_-]*):(?:\s+(.*))?$/);
    if (!match) fail(`${label}:${number + 1} is not a supported key/value line`);
    if (Array.isArray(parent.container)) fail(`${label}:${number + 1} mixes mapping keys into a list`);
    const [, key, rawValue = ""] = match;
    if (Object.prototype.hasOwnProperty.call(parent.container, key)) {
      fail(`${label}:${number + 1} duplicates key ${key}`);
    }
    if (rawValue.trim() === "") {
      // Peek: a following deeper line starting with "- " makes this a list.
      let next = number + 1;
      while (next < lines.length && stripComment(lines[next]).trim() === "") next += 1;
      const nextLine = next < lines.length ? stripComment(lines[next]) : "";
      const nextIndent = nextLine.length - nextLine.trimStart().length;
      const container = nextIndent > indent && nextLine.trim().startsWith("-") ? [] : {};
      parent.container[key] = container;
      stack.push({ indent, container, key });
    } else {
      parent.container[key] = parseScalar(rawValue, label);
    }
  }
  return root;
}

function asObject(value, label) {
  if (value === undefined || value === null || value === "") return {};
  if (typeof value !== "object" || Array.isArray(value)) fail(`${label} must be a mapping`);
  return value;
}

function asBoolean(value, fallback, label) {
  if (value === undefined || value === null || value === "") return fallback;
  if (typeof value !== "boolean") fail(`${label} must be true or false`);
  return value;
}

function asEnum(value, allowed, fallback, label) {
  if (value === undefined || value === null || value === "") return fallback;
  if (!allowed.includes(value)) fail(`${label} must be one of ${allowed.join(", ")}: ${value}`);
  return value;
}

function asCommand(value, label) {
  if (value === undefined || value === null || value === "") return [];
  const argv = Array.isArray(value) ? value : String(value).trim().split(/\s+/);
  if (!argv.every((item) => typeof item === "string" && item.length > 0 && !/[\r\n\0]/.test(item))) {
    fail(`${label} must be a non-empty argv list of strings`);
  }
  return argv;
}

function asPositiveInteger(value, fallback, label, max) {
  if (value === undefined || value === null || value === "") return fallback;
  if (!Number.isInteger(value) || value < 1 || value > max) fail(`${label} must be an integer between 1 and ${max}`);
  return value;
}

function asTimestamp(value, label) {
  if (value === undefined || value === null || value === "") return null;
  if (typeof value !== "string" || Number.isNaN(Date.parse(value))) fail(`${label} must be an RFC3339 timestamp`);
  return value;
}

export function resolveProfile(raw = {}, label = PROFILE_FILE) {
  const orchestratorRaw = asObject(raw.orchestrator, `${label} orchestrator`);
  const enabled = asBoolean(orchestratorRaw.enabled, false, `${label} orchestrator.enabled`);
  const system = orchestratorRaw.system ?? "";
  if (system !== "" && (typeof system !== "string" || !SYSTEM_RE.test(system))) {
    fail(`${label} orchestrator.system must be a lowercase identifier`);
  }
  if (enabled && system === "") fail(`${label} orchestrator.enabled requires orchestrator.system`);

  const ownersRaw = asObject(orchestratorRaw.surface_owners, `${label} orchestrator.surface_owners`);
  const surfaceOwners = {};
  for (const [surface, owner] of Object.entries(ownersRaw)) {
    if (HARNESS_OWNED_SURFACES.includes(surface)) {
      if (owner !== "harness") fail(`${label} orchestrator.surface_owners.${surface} is harness-owned and cannot be delegated`);
      continue;
    }
    if (!ORCHESTRATOR_OWNABLE_SURFACES.includes(surface)) {
      fail(`${label} orchestrator.surface_owners.${surface} is not a known surface`);
    }
    if (!SURFACE_OWNERS.has(owner)) fail(`${label} orchestrator.surface_owners.${surface} must be harness or orchestrator`);
  }
  for (const surface of ORCHESTRATOR_OWNABLE_SURFACES) {
    surfaceOwners[surface] = enabled ? (ownersRaw[surface] ?? "harness") : "harness";
  }

  const approvalRaw = asObject(orchestratorRaw.external_approval, `${label} orchestrator.external_approval`);
  const verifyCommand = asCommand(approvalRaw.verify_command, `${label} orchestrator.external_approval.verify_command`);
  const externalApproval = {
    enabled: enabled && verifyCommand.length > 0,
    system: enabled ? system : "",
    verifyCommand: enabled ? verifyCommand : [],
    timeoutSeconds: asPositiveInteger(approvalRaw.timeout_seconds, 30, `${label} orchestrator.external_approval.timeout_seconds`, 600),
    enforceFrom: asTimestamp(approvalRaw.enforce_from, `${label} orchestrator.external_approval.enforce_from`),
  };

  const numberingRaw = asObject(orchestratorRaw.numbering, `${label} orchestrator.numbering`);
  const numberingMode = asEnum(numberingRaw.mode, NUMBERING_MODES, "serial-main", `${label} orchestrator.numbering.mode`);
  const executionRaw = asObject(raw.execution_loop, `${label} execution_loop`);
  // execution_loop.checkpoint_layout works without an orchestrator; the
  // orchestrator key is kept for 1.9 profiles.
  const orchestratorLayout = asEnum(orchestratorRaw.checkpoint_layout, CHECKPOINT_LAYOUTS, "single", `${label} orchestrator.checkpoint_layout`);
  const checkpointLayout = executionRaw.checkpoint_layout === undefined || executionRaw.checkpoint_layout === null || executionRaw.checkpoint_layout === ""
    ? (enabled ? orchestratorLayout : "single")
    : asEnum(executionRaw.checkpoint_layout, CHECKPOINT_LAYOUTS, "single", `${label} execution_loop.checkpoint_layout`);
  const budgetMode = asEnum(executionRaw.budget_mode, BUDGET_MODES, "advisory", `${label} execution_loop.budget_mode`);
  if (surfaceOwners.budget === "orchestrator" && budgetMode === "enforced") {
    fail(`${label} orchestrator-owned budget requires execution_loop.budget_mode advisory or none`);
  }

  const methodRaw = asObject(raw.method, `${label} method`);
  const provider = methodRaw.provider ?? "native";
  if (typeof provider !== "string" || !PROVIDER_RE.test(provider)) {
    fail(`${label} method.provider must be a lowercase identifier (use none to declare no method provider)`);
  }
  const onUnavailable = asEnum(methodRaw.on_unavailable, METHOD_ON_UNAVAILABLE, "record-lower-grade", `${label} method.on_unavailable`);

  const processRaw = asObject(raw.process, `${label} process`);
  const minimumTier = asEnum(processRaw.minimum_tier, PROCESS_TIERS, "light", `${label} process.minimum_tier`);

  const guardRaw = asObject(asObject(raw.enforcement, `${label} enforcement`).guard, `${label} enforcement.guard`);
  let protect = [...GUARD_CLASSES];
  if (guardRaw.protect !== undefined && guardRaw.protect !== null) {
    if (!Array.isArray(guardRaw.protect) || guardRaw.protect.some((name) => !GUARD_CLASSES.includes(name))) {
      fail(`${label} enforcement.guard.protect must list only: ${GUARD_CLASSES.join(", ")}`);
    }
    protect = GUARD_CLASSES.filter((name) => guardRaw.protect.includes(name));
  }

  return {
    orchestrator: {
      enabled,
      system: enabled ? system : "",
      surfaceOwners,
      externalApproval,
      numbering: { mode: enabled ? numberingMode : "serial-main" },
      checkpointLayout,
    },
    executionLoop: { budgetMode, checkpointLayout },
    method: { provider, onUnavailable },
    process: { minimumTier },
    enforcement: { guard: { protect } },
  };
}

export function loadHarnessProfile(repoRoot) {
  const root = realpathSync(repoRoot);
  const profilePath = path.join(root, PROFILE_FILE);
  if (!existsSync(profilePath)) {
    return { present: false, path: PROFILE_FILE, ...resolveProfile({}) };
  }
  const stat = lstatSync(profilePath);
  if (stat.isSymbolicLink() || !stat.isFile()) fail(`${PROFILE_FILE} must be a regular repository file`);
  const raw = parseProfileYaml(readFileSync(profilePath, "utf8"));
  return { present: true, path: PROFILE_FILE, ...resolveProfile(raw) };
}

export function surfaceOwner(profile, surface) {
  if (HARNESS_OWNED_SURFACES.includes(surface)) return "harness";
  if (!ORCHESTRATOR_OWNABLE_SURFACES.includes(surface)) fail(`unknown surface: ${surface}`);
  return profile.orchestrator.surfaceOwners[surface];
}

function lookup(profile, dotted) {
  const aliases = {
    "orchestrator.enabled": profile.orchestrator.enabled,
    "orchestrator.system": profile.orchestrator.system,
    "orchestrator.numbering.mode": profile.orchestrator.numbering.mode,
    "orchestrator.checkpoint_layout": profile.orchestrator.checkpointLayout,
    "orchestrator.external_approval.enabled": profile.orchestrator.externalApproval.enabled,
    "execution_loop.budget_mode": profile.executionLoop.budgetMode,
    "method.provider": profile.method.provider,
    "method.on_unavailable": profile.method.onUnavailable,
    "execution_loop.checkpoint_layout": profile.executionLoop.checkpointLayout,
    "process.minimum_tier": profile.process.minimumTier,
    "enforcement.guard.protect": profile.enforcement.guard.protect.join(","),
  };
  for (const surface of [...ORCHESTRATOR_OWNABLE_SURFACES, ...HARNESS_OWNED_SURFACES]) {
    aliases[`orchestrator.surface_owners.${surface}`] = surfaceOwner(profile, surface);
  }
  if (!Object.prototype.hasOwnProperty.call(aliases, dotted)) fail(`unknown profile key: ${dotted}`);
  return aliases[dotted];
}

function main(argv) {
  let root = process.cwd();
  const rest = [];
  for (let index = 0; index < argv.length; index += 1) {
    if (argv[index] === "--root") root = argv[++index];
    else rest.push(argv[index]);
  }
  const [command, key] = rest;
  const profile = loadHarnessProfile(root);
  if (command === "get" && key) {
    const value = lookup(profile, key);
    process.stdout.write(`${typeof value === "string" ? value : JSON.stringify(value)}\n`);
  } else if (command === "json") {
    process.stdout.write(`${JSON.stringify(profile, null, 2)}\n`);
  } else if (command === "env") {
    // Shell-safe KEY=value lines for bash validators. Every value is already
    // restricted to identifier characters by resolveProfile().
    const owners = profile.orchestrator.surfaceOwners;
    const lines = {
      HP_PRESENT: profile.present,
      HP_ORCHESTRATOR_ENABLED: profile.orchestrator.enabled,
      HP_ORCHESTRATOR_SYSTEM: profile.orchestrator.system,
      HP_OWNER_PROGRESS_STATE: owners.progress_state,
      HP_OWNER_WBS_PROGRESS: owners.wbs_progress,
      HP_OWNER_DECISION_LOG: owners.decision_log,
      HP_OWNER_CURRENT_STATUS: owners.current_status,
      HP_OWNER_BUDGET: owners.budget,
      HP_EXTERNAL_APPROVAL: profile.orchestrator.externalApproval.enabled,
      HP_NUMBERING_MODE: profile.orchestrator.numbering.mode,
      HP_CHECKPOINT_LAYOUT: profile.orchestrator.checkpointLayout,
      HP_BUDGET_MODE: profile.executionLoop.budgetMode,
      HP_METHOD_PROVIDER: profile.method.provider,
      HP_METHOD_ON_UNAVAILABLE: profile.method.onUnavailable,
    };
    process.stdout.write(Object.entries(lines).map(([key, value]) => `${key}=${value}`).join("\n") + "\n");
  } else if (command === "check") {
    process.stdout.write(`Validated ${profile.present ? PROFILE_FILE : "default harness profile (no document-harness.yaml)"}.\n`);
  } else {
    fail("usage: harness-profile.mjs [--root <repository>] <check|json|env|get <key>>");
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
