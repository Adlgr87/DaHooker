---
name: dahooker-testing
description: How to test DaHooker — the npm test gate, Vitest layout and conventions, running a single test, what deserves a test, and the Java plugin coverage gap. Use when adding tests or when a change touches behaviour.
---

# Testing

## Gate

```bash
npm test     # tsc --noEmit && eslint --no-cache && vitest run && vite build
```

Never report success without it. Baseline: 8 files / 24 tests. When you add tests, update that count in `README.md` in the same change.

## Layout

Tests live next to the module: `src/lib/localModel.test.ts`, `src/pages/*.test.tsx`. Framework is Vitest + Testing Library + `jest-dom`; global mocks for browser APIs are in `src/test/setup.ts`.

## Writing a test

- Behaviour over implementation. Prefer "the command contains `--proto-redir '=https'`" to snapshotting whole scripts.
- Security-relevant logic deserves a test: approval sets, shell quoting, download verification, schema sanitising, URL allowlists.
- Use the existing fakes instead of hitting the network: see the fake `curl`/`llama-server` in `localModel.test.ts`.
- Keep tests deterministic and offline. No emulator, no device, no real LLM.

Run one file while iterating:

```bash
npx vitest run src/lib/localModel.test.ts
```

## Java plugins

There is **no JVM unit-test coverage** for `plugins/capacitor-privileges` or `plugins/capacitor-xposed`; `android/app/src/test` and `src/androidTest` hold only Capacitor stubs. If you add pure helpers (quoting, pid-file naming, id validation), add plain JUnit 4 tests under the plugin's `src/test/java` and a `testImplementation "junit:junit:4.13.2"` dependency, then run `./gradlew test`.

Do not write a test that needs Android framework classes unless you add Robolectric — say so rather than skipping silently.

## Before finishing

State plainly what is covered by tests and what is only checked by reading code. Do not inflate coverage claims.
