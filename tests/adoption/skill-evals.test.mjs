import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import path from "node:path";
import test from "node:test";
import { REPO_ROOT } from "./support/legacy-task-fixture.mjs";

const evals = JSON.parse(readFileSync(path.join(REPO_ROOT, ".agents/skills/skill-evals.json"), "utf8"));
const SKILLS = ["harness-adopt", "harness-issue", "harness-checkpoint", "harness-closeout", "harness-domain-review"];
const STOP = new Set(["the", "and", "for", "this", "that", "with", "use", "when", "user", "asks", "from", "into", "are", "its", "before", "after", "any", "all", "please", "주세요", "해주세요", "부탁드립니다", "이", "같이요"]);

function tokens(text) {
  return new Set((text.toLowerCase().match(/[a-z0-9]{3,}|[가-힣]{2,}/g) ?? []).filter((token) => !STOP.has(token)));
}

const descriptions = new Map(SKILLS.map((name) => {
  const skill = readFileSync(path.join(REPO_ROOT, ".agents/skills", name, "SKILL.md"), "utf8");
  return [name, tokens(skill.match(/^description: (.+)$/m)[1])];
}));

// Lexical proxy for trigger quality: how many prompt words the description shares.
function scores(prompt) {
  const words = tokens(prompt);
  return SKILLS.map((name) => ({ name, score: [...words].filter((word) => descriptions.get(name).has(word)).length }))
    .sort((left, right) => right.score - left.score);
}

test("the eval set covers every task skill with positive and negative cases", () => {
  assert.ok(evals.cases.length >= 10 && evals.cases.length <= 20, "10-20 trigger prompts");
  assert.equal(new Set(evals.cases.map(({ id }) => id)).size, evals.cases.length);
  for (const name of SKILLS) {
    assert.ok(evals.cases.filter(({ expected }) => expected === name).length >= 3, `${name} has at least three prompts`);
  }
  assert.ok(evals.cases.filter(({ expected }) => expected === null).length >= 3, "negative prompts exist");
  for (const { expected } of evals.cases) assert.ok(expected === null || SKILLS.includes(expected));
});

test("each skill description carries the trigger words of its own prompts", () => {
  for (const { id, prompt, expected } of evals.cases) {
    const ranked = scores(prompt);
    if (expected === null) {
      assert.ok(ranked[0].score <= 1, `${id}: no skill description should match strongly (${ranked[0].name}=${ranked[0].score})`);
      continue;
    }
    assert.equal(ranked[0].name, expected, `${id}: ${JSON.stringify(ranked.slice(0, 3))}`);
    assert.ok(ranked[0].score > ranked[1].score, `${id}: ${expected} must win clearly over ${ranked[1].name}`);
  }
});
