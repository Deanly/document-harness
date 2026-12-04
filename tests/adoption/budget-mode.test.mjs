import assert from "node:assert/strict";
import test from "node:test";
import { activateWithCheckpoint, legacyTaskFixture } from "./support/legacy-task-fixture.mjs";

const exhausted = (mode) => (text) => text
  .replace(/^  mode: advisory$/m, `  mode: ${mode}`)
  .replace(/^  iterations_used: 0$/m, "  iterations_used: 10");

const ENFORCED = "execution_loop:\n  budget_mode: enforced\n";

test("the default budget mode is advisory", (t) => {
  const fixture = legacyTaskFixture(t, { prefix: "harness-budget-default-" });
  activateWithCheckpoint(fixture, { mutateCheckpoint: exhausted("advisory") });
  const result = fixture.run("validate-execution-loop.sh", ["--all"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /warning: advisory budget limit reached/);
});

test("enforced budget mode keeps the v1 stop barrier", (t) => {
  const fixture = legacyTaskFixture(t, { prefix: "harness-budget-enforced-", profile: ENFORCED });
  activateWithCheckpoint(fixture, { mutateCheckpoint: exhausted("enforced") });
  const refused = fixture.run("validate-execution-loop.sh", ["--all"]);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /exhausted checkpoint budget requires stopped\/BUDGET_EXCEEDED/);

  // A legacy checkpoint without budget.mode is still enforced, and a
  // checkpoint may be stricter than the advisory repository default.
  const legacy = legacyTaskFixture(t, { prefix: "harness-budget-legacy-" });
  activateWithCheckpoint(legacy, { mutateCheckpoint: (text) => exhausted("enforced")(text).replace(/^  mode: enforced\n/m, "") });
  assert.notEqual(legacy.run("validate-execution-loop.sh", ["--all"]).status, 0);
});

test("advisory budget mode reports limits without forcing a stop", (t) => {
  const fixture = legacyTaskFixture(t, {
    prefix: "harness-budget-advisory-",
    profile: "orchestrator:\n  enabled: true\n  system: lab\n  surface_owners:\n    budget: orchestrator\nexecution_loop:\n  budget_mode: advisory\n",
  });
  activateWithCheckpoint(fixture, { mutateCheckpoint: (text) => exhausted("advisory")(text).replace(/^  iterations_used: 10$/m, "  iterations_used: 14") });
  const result = fixture.run("validate-execution-loop.sh", ["--all"]);
  assert.equal(result.status, 0, result.stderr);
  assert.match(result.stderr, /warning: advisory budget limit reached/);
});

test("none budget mode lets the orchestrator own budget fields", (t) => {
  const fixture = legacyTaskFixture(t, {
    prefix: "harness-budget-none-",
    profile: "orchestrator:\n  enabled: true\n  system: lab\n  surface_owners:\n    budget: orchestrator\nexecution_loop:\n  budget_mode: none\n",
  });
  activateWithCheckpoint(fixture, {
    mutateCheckpoint: (text) => text.replace(/^budget:\n(?:  .*\n)+/m, "budget:\n  mode: none\n"),
  });
  const result = fixture.run("validate-execution-loop.sh", ["--all"]);
  assert.equal(result.status, 0, result.stderr);
});

test("a checkpoint cannot relax the repository budget mode", (t) => {
  const fixture = legacyTaskFixture(t, { prefix: "harness-budget-relax-" });
  activateWithCheckpoint(fixture, { mutateCheckpoint: exhausted("none") });
  const refused = fixture.run("validate-execution-loop.sh", ["--all"]);
  assert.notEqual(refused.status, 0);
  assert.match(refused.stderr, /budget.mode 'none' is weaker than execution_loop.budget_mode 'advisory'/);

  const invalid = legacyTaskFixture(t, {
    prefix: "harness-budget-invalid-",
    profile: "orchestrator:\n  enabled: true\n  system: lab\n  surface_owners:\n    budget: orchestrator\nexecution_loop:\n  budget_mode: enforced\n",
  });
  const profileError = invalid.run("validate-execution-loop.sh", ["--all"]);
  assert.notEqual(profileError.status, 0);
  assert.match(profileError.stderr, /orchestrator-owned budget requires execution_loop.budget_mode advisory or none/);
});
