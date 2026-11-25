import assert from "node:assert/strict";
import { readFileSync, writeFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { legacyTaskFixture, REPO_ROOT } from "./support/legacy-task-fixture.mjs";

test("the adoption profile and entry docs no longer carry server delivery rules", () => {
  const profile = readFileSync(path.join(REPO_ROOT, "docs/_templates/document-harness.yaml"), "utf8");
  assert.doesNotMatch(profile, /bind_host|port_mode/);
  assert.match(profile, /delivery: standalone-html/);
  for (const file of ["AGENTS.md", "docs/ADOPT.md", "docs/_templates/adoption/agents.md", "docs/_templates/adoption/adopt.md", "docs/guide/human-control-view.md", "docs/architecture/human-control-view-plane.md", ".agents/skills/operate-document-harness/SKILL.md"]) {
    const text = readFileSync(path.join(REPO_ROOT, file), "utf8");
    assert.doesNotMatch(text, /이 계약은 아래 및 이전 문서의/, `${file} must not keep the override phrase`);
    assert.doesNotMatch(text, /human-view start` 후 `human-view url`|run `\.\/runtime\/document-harness-view\/bin\/human-view start`, then `url`/, `${file} must not route Board open to a server`);
  }
});

test("validate-execution-loop rejects a reintroduced server start rule", (t) => {
  const fixture = legacyTaskFixture(t, { prefix: "harness-retired-board-" });
  const guide = path.join(fixture.docs, "guide/human-control-view.md");
  writeFileSync(guide, `${readFileSync(guide, "utf8")}\n| \`View start\` | \`human-view start\` 후 \`human-view url\` |\n`);
  const result = fixture.run("validate-execution-loop.sh", ["--all"]);
  assert.notEqual(result.status, 0);
  assert.match(result.stderr, /retired Board server rule/);
});
