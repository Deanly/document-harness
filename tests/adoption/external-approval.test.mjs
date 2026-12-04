import assert from "node:assert/strict";
import { execFileSync, spawnSync } from "node:child_process";
import { createHash } from "node:crypto";
import { mkdir, mkdtemp, rm, writeFile } from "node:fs/promises";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { fileURLToPath } from "node:url";
import { scanReceipts, verifyExternalAuthority } from "../../docs/lib/external-approval.mjs";
import { loadHarnessProfile } from "../../docs/lib/harness-profile.mjs";
import { validateDomainDesignAuthority } from "../../docs/lib/domain-design-authority.mjs";

const REPO_ROOT = path.resolve(path.dirname(fileURLToPath(import.meta.url)), "../..");

function sha256(value) {
  return createHash("sha256").update(value).digest("hex");
}

async function write(root, relativePath, value) {
  const target = path.join(root, relativePath);
  await mkdir(path.dirname(target), { recursive: true });
  await writeFile(target, value, "utf8");
}

// A tiny ledger: approvals.json maps approvalId -> ledger record.
const LEDGER_SCRIPT = `
const fs = require("node:fs");
const request = JSON.parse(fs.readFileSync(0, "utf8"));
if (process.env.LEDGER_MODE === "crash") process.exit(3);
if (process.env.LEDGER_MODE === "hang") setTimeout(() => {}, 60000);
else {
  const ledger = JSON.parse(fs.readFileSync("ledger/approvals.json", "utf8"));
  const record = ledger[request.approvalId];
  process.stdout.write(JSON.stringify(record
    ? { schemaVersion: 1, status: "confirmed", approvalId: request.approvalId, ...record }
    : { schemaVersion: 1, status: "unknown" }));
}
`;

const DIGEST = "a".repeat(64);

function receipt(extra = {}) {
  return {
    schemaVersion: 1,
    decisionId: "HPD-1",
    candidateId: "POL-1",
    decision: "approved",
    decidedBy: { actorKind: "human", identifier: "owner@example" },
    decidedAt: "2026-11-20T00:00:00Z",
    sourceFence: { repositoryRevision: "0".repeat(40), sourceHashes: [DIGEST] },
    effectiveRef: "docs/governance/policy.md",
    effectiveSha256: DIGEST,
    ...extra,
  };
}

const REFERENCE = {
  system: "lab",
  approvalId: "APR-42",
  decidedAt: "2026-11-20T00:00:00Z",
  decider: "owner@example",
  sourceDigest: `sha256:${DIGEST}`,
};

async function repoWithLedger(t, { profileExtra = "", ledger = { "APR-42": { decidedAt: "2026-11-20T00:00:00.000Z", decider: "owner@example", sourceDigest: `sha256:${DIGEST}` } } } = {}) {
  const root = await mkdtemp(path.join(os.tmpdir(), "external-approval-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await write(root, "ledger/verify.cjs", LEDGER_SCRIPT);
  await write(root, "ledger/approvals.json", JSON.stringify(ledger));
  await write(root, "document-harness.yaml", `schema_version: 1
orchestrator:
  enabled: true
  system: lab
  external_approval:
    verify_command:
      - ${process.execPath}
      - ledger/verify.cjs
    timeout_seconds: 2
${profileExtra}`);
  return root;
}

test("without a profile the external approval contract is shape-only and unchanged", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "external-approval-none-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  assert.equal(loadHarnessProfile(root).orchestrator.externalApproval.enabled, false);
  assert.deepEqual(verifyExternalAuthority({ repoRoot: root, receipt: receipt(), receiptRef: "r.json" }).status, "not-configured");
  assert.equal(verifyExternalAuthority({ repoRoot: root, receipt: receipt({ externalAuthority: REFERENCE }), receiptRef: "r.json" }).status, "not-configured");
  assert.throws(
    () => verifyExternalAuthority({ repoRoot: root, receipt: receipt({ externalAuthority: { ...REFERENCE, sourceDigest: `sha256:${"b".repeat(64)}` } }), receiptRef: "r.json" }),
    /sourceDigest does not bind/,
  );
  assert.throws(
    () => verifyExternalAuthority({ repoRoot: root, receipt: receipt({ externalAuthority: { ...REFERENCE, decider: "someone-else" } }), receiptRef: "r.json" }),
    /decider must equal/,
  );
  assert.throws(
    () => verifyExternalAuthority({ repoRoot: root, receipt: receipt({ externalAuthority: { ...REFERENCE, extra: 1 } }), receiptRef: "r.json" }),
    /not allowed/,
  );
});

test("a configured ledger confirms matching receipts and fails closed otherwise", async (t) => {
  const root = await repoWithLedger(t);
  const confirmed = verifyExternalAuthority({ repoRoot: root, receipt: receipt({ externalAuthority: REFERENCE }), receiptRef: "r.json" });
  assert.equal(confirmed.status, "confirmed");
  assert.equal(confirmed.approvalId, "APR-42");

  assert.throws(() => verifyExternalAuthority({ repoRoot: root, receipt: receipt(), receiptRef: "r.json" }), /has no externalAuthority/);
  assert.throws(
    () => verifyExternalAuthority({ repoRoot: root, receipt: receipt({ externalAuthority: { ...REFERENCE, approvalId: "APR-404" } }), receiptRef: "r.json" }),
    /not confirmed/,
  );
  assert.throws(
    () => verifyExternalAuthority({ repoRoot: root, receipt: receipt({ externalAuthority: { ...REFERENCE, system: "other" } }), receiptRef: "r.json" }),
    /does not match configured orchestrator/,
  );
});

test("ledger disagreement, crashes, and timeouts fail closed", async (t) => {
  const root = await repoWithLedger(t, { ledger: { "APR-42": { decidedAt: "2026-11-20T00:00:00Z", decider: "impostor", sourceDigest: `sha256:${DIGEST}` } } });
  assert.throws(() => verifyExternalAuthority({ repoRoot: root, receipt: receipt({ externalAuthority: REFERENCE }), receiptRef: "r.json" }), /decider does not match/);

  const previous = process.env.LEDGER_MODE;
  t.after(() => { if (previous === undefined) delete process.env.LEDGER_MODE; else process.env.LEDGER_MODE = previous; });
  process.env.LEDGER_MODE = "crash";
  assert.throws(() => verifyExternalAuthority({ repoRoot: root, receipt: receipt({ externalAuthority: REFERENCE }), receiptRef: "r.json" }), /exited 3/);
  process.env.LEDGER_MODE = "hang";
  assert.throws(() => verifyExternalAuthority({ repoRoot: root, receipt: receipt({ externalAuthority: REFERENCE }), receiptRef: "r.json" }), /could not run/);
});

test("enforce_from grandfathers only older receipts without a reference", async (t) => {
  const root = await repoWithLedger(t, { profileExtra: "" });
  await write(root, "document-harness.yaml", `orchestrator:
  enabled: true
  system: lab
  external_approval:
    verify_command: [${process.execPath}, ledger/verify.cjs]
    enforce_from: "2026-11-21T00:00:00Z"
`);
  assert.equal(verifyExternalAuthority({ repoRoot: root, receipt: receipt(), receiptRef: "r.json" }).status, "grandfathered");
  assert.throws(
    () => verifyExternalAuthority({ repoRoot: root, receipt: receipt({ decidedAt: "2026-11-22T00:00:00Z" }), receiptRef: "r.json" }),
    /has no externalAuthority/,
  );
});

test("authority libraries and the repository validator consult the ledger", async (t) => {
  const root = await repoWithLedger(t);
  const modelRef = "docs/design/contexts/payment/domain-model.md";
  const receiptRef = "docs/design/receipts/payment-human-r1.json";
  const model = `---
type: design
design_kind: bounded-context
status: current
bounded_context: payment
bounded_context_id: BC-PAYMENT
model_revision: 1
validation_status: approved
validation_ref: ${receiptRef}
domain_expert_agent: ai-domain-expert
authority_mode: human-confirmed
decision_tier: material
board_review_level: business-rule
board_review_status: confirmed
---

# Payment
`;
  const designReceipt = {
    schemaVersion: 2,
    kind: "domain-design-approval",
    receiptId: "DDD-HUMAN-PAYMENT-1",
    decision: "approved",
    documentRef: modelRef,
    documentSha256: sha256(model),
    modelRevision: 1,
    boundedContext: "payment",
    authorityMode: "human-confirmed",
    decisionTier: "material",
    modelingLevel: "business-rule",
    decidedBy: { actorKind: "human", identifier: "owner@example" },
    decidedAt: "2026-11-20T00:00:00Z",
    reason: "Confirmed the customer-visible payment rule.",
    evidenceRefs: [modelRef],
    challengeSummary: "Reviewed.",
  };
  await write(root, modelRef, model);
  await write(root, receiptRef, JSON.stringify(designReceipt));
  await assert.rejects(validateDomainDesignAuthority({ root, documentPath: modelRef }), /has no externalAuthority/);

  await write(root, "ledger/approvals.json", JSON.stringify({
    "APR-77": { decidedAt: "2026-11-20T00:00:00Z", decider: "owner@example", sourceDigest: `sha256:${sha256(model)}` },
  }));
  await write(root, receiptRef, JSON.stringify({
    ...designReceipt,
    externalAuthority: { system: "lab", approvalId: "APR-77", decidedAt: "2026-11-20T00:00:00Z", decider: "owner@example", sourceDigest: `sha256:${sha256(model)}` },
  }));
  const result = await validateDomainDesignAuthority({ root, documentPath: modelRef });
  assert.equal(result.authorityMode, "human-confirmed");

  const scan = scanReceipts(root);
  assert.deepEqual(scan.results.map(({ path: p, status }) => [p, status]), [[receiptRef, "confirmed"]]);

  // The distribution validator honours the target profile through its own lib copy.
  const cli = spawnSync(process.execPath, [path.join(REPO_ROOT, "docs/lib/external-approval.mjs"), "--root", root, "--all"], { encoding: "utf8" });
  assert.equal(cli.status, 0, cli.stderr);
  assert.match(cli.stdout, /confirmed against lab/);
});

test("invalid orchestrator profiles fail validation instead of degrading silently", async (t) => {
  const root = await mkdtemp(path.join(os.tmpdir(), "external-approval-profile-"));
  t.after(() => rm(root, { recursive: true, force: true }));
  await write(root, "document-harness.yaml", "orchestrator:\n  enabled: true\n");
  assert.throws(() => loadHarnessProfile(root), /requires orchestrator.system/);
  await write(root, "document-harness.yaml", "orchestrator:\n  enabled: true\n  system: lab\n  surface_owners:\n    domain_authority: orchestrator\n");
  assert.throws(() => loadHarnessProfile(root), /harness-owned/);
  const result = spawnSync(process.execPath, [path.join(REPO_ROOT, "docs/lib/harness-profile.mjs"), "--root", root, "check"], { encoding: "utf8" });
  assert.equal(result.status, 1);
  assert.match(execFileSync(process.execPath, [path.join(REPO_ROOT, "docs/lib/harness-profile.mjs"), "--root", REPO_ROOT, "get", "execution_loop.budget_mode"], { encoding: "utf8" }), /^advisory/);
});
