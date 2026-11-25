import assert from "node:assert/strict";
import test from "node:test";
import { checkDocument, checkRepository } from "../../docs/lib/doc-metadata.mjs";
import { REPO_ROOT } from "./support/legacy-task-fixture.mjs";

const doc = ({ fmUpdated = "2026-11-26", bulletUpdated = "2026-11-26", created = "2026-07-15", log = "2026-11-26" } = {}) => `---
type: guide
created: ${created}
updated: ${fmUpdated}
---

# Example

- Created: ${created}
- Updated: ${bulletUpdated}

## Change Log

- ${log}: changed.
`;

test("the distribution has consistent document date metadata", () => {
  const { checked, errors } = checkRepository(REPO_ROOT);
  assert.ok(checked > 40);
  assert.deepEqual(errors, []);
});

test("frontmatter and first-screen dates must agree", () => {
  assert.deepEqual(checkDocument("docs/guide/x.md", doc()), []);
  assert.match(checkDocument("docs/guide/x.md", doc({ bulletUpdated: "2026-08-01" }))[0], /does not match first-screen Updated/);
  assert.match(checkDocument("docs/guide/x.md", doc({ fmUpdated: "2026-07-01", bulletUpdated: "2026-07-01", log: "2026-07-01" }))[0], /earlier than created/);
  assert.match(checkDocument("docs/guide/x.md", doc({ log: "2026-12-01" }))[0], /newest Change Log entry 2026-12-01 is later than updated/);
  assert.deepEqual(checkDocument("docs/design/x.md", doc({ log: "2026-12-01" })), [], "design docs are governed by exact-byte authority receipts");
});
