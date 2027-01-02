---
name: dahooker-security-review
description: Security review checklist for DaHooker — privileged execution, prompt injection via untrusted artifacts, download integrity, MCP trust and Android packaging. Use before declaring a change safe, or when triaging a reviewer's findings.
---

# Security review

Run this list before writing "secure", "no injection" or "verified". Cite file:line for every answer; if you cannot, mark it unverified.

## 1. Command construction

- [ ] Every path to `su`, Shizuku, Termux or `exec` uses argv arrays or `shellQuote()`.
- [ ] No interpolated value is unquoted. List each one and its mechanism.
- [ ] Semgrep `command-injection-process-builder` hits are triaged individually (they are expected in `PrivilegesPlugin.java` and are false positives).

## 2. Approval gate

- [ ] Any new tool that can act privileged is in `APPROVAL_REQUIRED_TOOLS`.
- [ ] The approval dialog shows the exact command/context; the user is not approving blind.
- [ ] No approval is reused across requests or tabs.

## 3. Untrusted input

- [ ] APK strings, `.so` symbols, `jadx`/`frida` output and MCP payloads are treated as data, not instructions.
- [ ] MCP descriptions/results carry the untrusted marker and schemas are validated.
- [ ] Remote skills and imported manifests cannot become system-prompt instructions unmarked.
- [ ] Manifest redaction covers more than URLs (plain API keys, tokens).

## 4. Downloads and files

- [ ] Model download: HTTPS on every redirect, SHA-256 required, size capped, atomic replace.
- [ ] `downloadFile`: filename reduced to one safe component; only HTTPS opened.
- [ ] Temp files are removed on failure.

## 5. Android surface

- [ ] Receiver/service exported only if required, with the strongest available protection; document residual risk.
- [ ] `allowBackup=false`, no cleartext except loopback.
- [ ] Variant artefacts: exactly one Xposed entry point active.
- [ ] api102 release ships `java_init.list` and the R8 keep rules.

## 6. Reporting

- [ ] Distinguish **verified** (you ran it) from **inferred** from code.
- [ ] Keep the README `NO MEDIDO` list current: device, Shizuku, LSPosed/Vector, Termux, Frida, local inference, API 36/37.
- [ ] Never write "no path traversal" or "no injection" without naming the check that rules it out.

## Expected residual risks (already documented)

Exported Termux receiver protected only by a 128-bit token; `PackageInfoFlags` overloads unhooked; root hiding only hooks `File.exists()`; blocklist regex false-positives on hosts containing `ads`/`collect`.
