---
name: dahooker-privileged-exec
description: How privileged command execution works in DaHooker — root/Shizuku/normal shell selection, argv arrays vs shell strings, shellQuote, timeouts, output bounds, process-tree kill and cancellation. Read before touching PrivilegesPlugin.java or any exec path.
---

# Privileged execution

`plugins/capacitor-privileges/android/.../PrivilegesPlugin.java` picks one of three shells per call: Shizuku (preferred), root (`su`), or the normal shell. Everything below is a hard rule.

## Never build a shell string from untrusted input

- Root path: `buildShellCommand(command, args)` applies `shellQuote()` to the command **and** to every argument. Keep it that way.
- Shizuku and normal paths use argv arrays (`buildCommandArray`) — no shell involved.
- The only value interpolated into the process-tree killer script is an `int` pid.
- `exec('sh', ['-c', command])` on the JS side is acceptable **only** for developer-controlled constant scripts (`src/lib/toolchain.ts`). A path coming from an APK, an MCP server or user input must go through argv or `shellQuote`.

If you add a new exec path, follow the existing shape: validate, quote, bound, capture, clean up.

## Quoting

`shellQuote()` lives in `src/lib/localModel.ts` (TS) and is mirrored in `XposedStatusPlugin.shellQuote` (Java). POSIX single-quote escaping: wrap in `'`, replace `'` with `'\''`. Tests exist for the TS version; extend them if you change it.

## Timeouts, bounds and cancellation

- `timeoutMs` is clamped (1 s … 600 s); `maxOutputBytes` likewise.
- Readers are bounded; output beyond the cap is truncated and flagged.
- `cancelOperation({operationId})` kills the tree (recursive `/proc` walk, TERM then KILL) and rejects the pending call.
- The process map is keyed by a client-supplied `executionId`; reject duplicates rather than orphaning the previous `PluginCall`.
- Known gap: native HTTP requests and already-dispatched Termux commands can outlive cancellation until their own timeout. Do not claim otherwise in the README.

## Things that look like bugs but are not

- `ProcessBuilder` call sites trip Semgrep's `command-injection-process-builder`. They are false positives: argv arrays or `shellQuote`, with only an `int` interpolated in the killer.
- `DaHookerHttpPlugin` is an outbound client (`HttpURLConnection`), not a local server. There is no network-reachable root endpoint.

## Before you claim "no injection"

Show the actual command construction line and say which quoting mechanism covers each interpolated value. If you cannot, treat it as unverified.
