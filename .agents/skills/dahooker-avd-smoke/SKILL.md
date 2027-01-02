---
name: dahooker-avd-smoke
description: Device smoke test for DaHooker on the rooted AVD — boot the dahooker_test device, drive the app with Mobile MCP and Chrome DevTools Protocol, capture screenshots/DOM/logcat/exit-info, and record what was and was not exercised.
---

# AVD smoke

Use when asked to verify the app runs, or when a change touches the UI, the native bridge or the agent loop.

## Scope

Smoke proves the app opens and its main flows respond on an emulator. It does **not** prove physical-device behaviour, Shizuku, LSPosed/Vector, Termux, Frida or real local inference. Write that boundary into the report every time.

## Procedure

1. Start the rooted `dahooker_test` AVD (Android 15 / API 35). Note: this is below the `compileSdk`/`targetSdk` 37 level, so runtime behaviour on API 36/37 stays **NO MEDIDO**.
2. Install the exact APK under test; record its SHA-256 in the report.
3. Drive the UI with Mobile MCP + CDP navigation. Cover at minimum:
   - Home renders, device overview populated.
   - Project opens each tab (Quick Functions, AI Reverse, Xposed, Frida, SO analysis, repository).
   - Settings opens; LLM/MCP/local-model screens reachable.
   - Open and close the Project AI tab — assert no stale approval dialog remains.
4. Capture evidence: screenshots per screen, DOM snapshot, `logcat`, and `exit-info`. Save them outside the repo unless the user asks to commit them.
5. Report: what rendered, what crashed, what was only partially exercised.

## Reporting rules

- Say "rendered without an app crash", not "works".
- List anything you could not exercise as NO MEDIDO rather than dropping it.
- If a screen needs root/Shizuku/Termux and none is available, say the control stayed unavailable instead of skipping silently.

## Clean up

Stop the AVD session when finished. Do not leave emulator snapshots or APKs inside the repository.
