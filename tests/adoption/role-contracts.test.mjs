import assert from "node:assert/strict";
import { cpSync, copyFileSync, mkdtempSync, readFileSync, rmSync, unlinkSync, writeFileSync } from "node:fs";
import os from "node:os";
import path from "node:path";
import test from "node:test";
import { checkRoleContracts } from "../../docs/lib/role-contracts.mjs";
import { REPO_ROOT } from "./support/legacy-task-fixture.mjs";

function copyRepo(t) {
  const root = mkdtempSync(path.join(os.tmpdir(), "harness-roles-"));
  t.after(() => rmSync(root, { recursive: true, force: true }));
  cpSync(path.join(REPO_ROOT, "docs"), path.join(root, "docs"), { recursive: true });
  copyFileSync(path.join(REPO_ROOT, "AGENTS.md"), path.join(root, "AGENTS.md"));
  return root;
}

function mutate(root, roleId, change) {
  const file = path.join(root, "docs/_templates/roles", `${roleId}.json`);
  const contract = JSON.parse(readFileSync(file, "utf8"));
  change(contract);
  writeFileSync(file, JSON.stringify(contract, null, 2));
}

test("distributed role contracts and the Lab binding example are valid", () => {
  const { roles, errors } = checkRoleContracts(REPO_ROOT);
  assert.deepEqual(errors, []);
  assert.deepEqual(roles, ["ai-domain-expert", "closeout-owner", "document-issuer"]);
  const expert = JSON.parse(readFileSync(path.join(REPO_ROOT, "docs/_templates/roles/ai-domain-expert.json"), "utf8"));
  const issuer = JSON.parse(readFileSync(path.join(REPO_ROOT, "docs/_templates/roles/document-issuer.json"), "utf8"));
  const closeout = JSON.parse(readFileSync(path.join(REPO_ROOT, "docs/_templates/roles/closeout-owner.json"), "utf8"));
  assert.ok(expert.authorityRank < closeout.authorityRank && closeout.authorityRank < issuer.authorityRank, "authority order must match the DDD guide");
  assert.equal(issuer.standingApproval.required, true);
});

test("role contracts cannot claim human authority or unknown context", (t) => {
  const root = copyRepo(t);
  mutate(root, "ai-domain-expert", (contract) => { contract.authorityRank = 1; });
  mutate(root, "document-issuer", (contract) => { contract.escalatesTo = "pm"; contract.contextPacket = "everything"; });
  mutate(root, "closeout-owner", (contract) => { contract.requiredReads.push("docs/guide/missing.md"); contract.extra = true; });
  const { errors } = checkRoleContracts(root);
  for (const pattern of [
    /ai-domain-expert.json: authorityRank must be an integer >= 2/,
    /document-issuer.json: escalatesTo must be human-decision-owner/,
    /document-issuer.json: contextPacket everything is not defined/,
    /closeout-owner.json: requiredReads entry does not exist: docs\/guide\/missing.md/,
    /closeout-owner.json: unknown field extra/,
  ]) assert.ok(errors.some((message) => pattern.test(message)), `${pattern} not in ${errors.join("\n")}`);
});

test("a missing required role or an unmapped binding example fails", (t) => {
  const root = copyRepo(t);
  unlinkSync(path.join(root, "docs/_templates/roles/closeout-owner.json"));
  const { errors } = checkRoleContracts(root);
  assert.ok(errors.some((message) => /closeout-owner.json: required role contract is missing/.test(message)));
  assert.ok(errors.some((message) => /silverstone-agent-lab\/closeout-owner.json: example must map to a role contract/.test(message)));
});
