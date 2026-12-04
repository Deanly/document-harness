import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { activateWithCheckpoint, legacyTaskFixture, REPO_ROOT } from "./support/legacy-task-fixture.mjs";

const grade = (value) => (text) => text.replace(/^method_grade:$/m, `method_grade: ${value}`);

test("a missing method provider lowers the grade without blocking by default", (t) => {
  const fixture = legacyTaskFixture(t, { prefix: "harness-method-default-" });
  activateWithCheckpoint(fixture, { mutateCheckpoint: grade("unavailable") });
  const result = fixture.run("validate-execution-loop.sh", ["--all"]);
  assert.equal(result.status, 0, result.stderr);
});

test("method.on_unavailable: block refuses running work without the provider", (t) => {
  const fixture = legacyTaskFixture(t, { prefix: "harness-method-block-", profile: "method:\n  provider: superpowers\n  on_unavailable: block\n" });
  activateWithCheckpoint(fixture, { mutateCheckpoint: grade("unavailable") });
  const refused = fixture.run("validate-execution-loop.sh", ["--all"]);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /method.on_unavailable is block/);
});

test("provider none requires the not-applicable grade", (t) => {
  const fixture = legacyTaskFixture(t, { prefix: "harness-method-none-", profile: "method:\n  provider: none\n" });
  activateWithCheckpoint(fixture, { mutateCheckpoint: grade("verified") });
  const refused = fixture.run("validate-execution-loop.sh", ["--all"]);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /method.provider is none/);

  const accepted = legacyTaskFixture(t, { prefix: "harness-method-none-ok-", profile: "method:\n  provider: none\n" });
  activateWithCheckpoint(accepted, { mutateCheckpoint: grade("not-applicable") });
  assert.equal(accepted.run("validate-execution-loop.sh", ["--all"]).status, 0);
});

test("entry documents reference the method provider contract instead of duplicating it", () => {
  for (const file of ["README.md", "AGENTS.md", "CLAUDE.md", "docs/EXECUTE.md", "docs/ADOPT.md", "docs/_templates/adoption/agents.md", "docs/_templates/adoption/execute.md"]) {
    const text = readFileSync(path.join(REPO_ROOT, file), "utf8");
    assert.doesNotMatch(text, /Superpowers is a required execution-method dependency/, file);
    assert.match(text, /docs\/guide\/execution-method\.md/, file);
  }
  const guide = readFileSync(path.join(REPO_ROOT, "docs/guide/execution-method.md"), "utf8");
  assert.match(guide, /## Method Provider/);
  assert.match(guide, /provider: native/);
  assert.match(guide, /`superpowers`/);
});
