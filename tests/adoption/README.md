# Adoption release acceptance

The release gate is deterministic and does not install packages or browsers while it runs. Since 2.0 the core gate needs only Node, Git, and a POSIX shell; nothing has to be installed first.

Run the complete release acceptance from the repository root:

```bash
./tests/adoption/run-all.sh
```

Set `DOCUMENT_HARNESS_ACCEPTANCE_QUIET=1` when CI should print only the final JSON summary on success; failed gate logs are always retained.

The command discovers all initializer, fixture, and Reference View tests, runs every public validator, and emits one JSON summary. A passing distribution reports `status: PLAN_READY` and `releaseAcceptance: passed`. It does not report a target repository as `MIGRATION_VERIFIED`.

## Optional Board browser gate

The Board (`view` profile) is optional, so the real Chrome/Chromium interaction and visual gate is opt-in. Run it when you change the Reference View UI:

```bash
npm --prefix tests/adoption ci
npm --prefix tests/adoption run setup:browser
DOCUMENT_HARNESS_BROWSER_GATE=1 ./tests/adoption/run-all.sh
```

An existing dependency/browser installation can be reused with:

- `DOCUMENT_HARNESS_NODE_MODULES`: directory containing `playwright`, `pngjs`, and `pixelmatch`
- `PLAYWRIGHT_CHROMIUM_EXECUTABLE_PATH` or `DOCUMENT_HARNESS_CHROME_EXECUTABLE_PATH`: explicit Chrome/Chromium executable
- `PLAYWRIGHT_BROWSERS_PATH`: Playwright-managed browser cache

When the gate is requested, missing dependencies or browser executables fail it; they are never silently skipped.
