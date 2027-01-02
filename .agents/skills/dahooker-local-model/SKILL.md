---
name: dahooker-local-model
description: Local GGUF model download and llama-server control in DaHooker — HTTPS-only redirects, mandatory SHA-256, size cap, command generation and the stop/restart logic. Read before touching localModel.ts or the Settings local-model screen.
---

# Local model

`src/lib/localModel.ts` generates the shell commands that Termux runs; `src/pages/Settings.tsx` collects the URL and checksum.

## Invariants (all load-bearing)

- **HTTPS on every hop.** The curl call carries `--proto '=https' --proto-redir '=https'`. Without `--proto-redir` a 302 to `http://` is followed and the checksum then vouches for a payload nobody approved.
- **SHA-256 is mandatory.** `buildLocalDownloadCommand` throws when the checksum is missing or not 64 hex chars. The Settings field is labelled "(required)".
- **Size cap.** `--max-filesize` plus a post-download `stat -c %s` check against `LOCAL_MODEL_MAX_BYTES`.
- **Atomic replace.** Download to `<target>.<key>.part`, verify, then `mv` over the target. A failed hash deletes the part and keeps the previous model.
- **Filename sanitising.** `modelFileName()` reduces the URL basename to `[a-zA-Z0-9._-]`.
- **Start refuses to run blind.** `buildLocalStartCommand` aborts if the model file is missing.

Keep the TS tests in `localModel.test.ts` in sync; they assert the exact curl flags and the failure path with a fake `curl`.

## Loopback server

`llama-server` binds `127.0.0.1:8080` and defaults to the **loaded model's own context length** — there is no hardcoded `-c`. Default model Qwen2.5 1.5B Instruct Q4_K_M (~986 MB). That is enough for offline smoke checks, not for real agentic reversing — say so plainly instead of overselling it.

The window can be capped explicitly with `-c` (Settings → LLM → *Context size* in the local-model card, stored as `localContextTokens`). Leave it empty to let the server decide; set it lower on devices with little RAM. The same applies to the agent prompt budget: there is no reduced ceiling for local providers any more — one budget fits every provider and the model decides what fits.

## Stop logic

`stopOldServerScript()` reads the pid file, confirms `/proc/<pid>/cmdline` contains `llama-server`, then TERM → wait → KILL, and refuses to delete the pid file if the process did not stop. Preserve that behaviour: deleting the pid file while the process lives leaks a server.

## Adding options

Any new flag must be a constant in this file, not interpolated from UI text. If a value has to come from the user, pass it through `shellQuote()` and add a test.
