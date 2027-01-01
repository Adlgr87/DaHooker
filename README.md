# DaHooker

DaHooker is an Android-first reverse-engineering and pentest toolkit with a web UI. It combines root and Shizuku execution, Xposed/LSPosed hooks, Frida, native ELF inspection, a device toolchain, and an AI agent that can use those capabilities with explicit approval.

> Use DaHooker only on devices and applications you own or have explicit permission to test. Privileged agent tools require confirmation before execution.

## Current capabilities

- **Root + Shizuku**
  - Root verification with the device's supported `su` syntax.
  - Shizuku permission flow and privileged process execution.
  - Normal-shell fallback when neither root nor Shizuku is available.
  - Concurrent stdout/stderr capture, timeouts, output limits, and shell-quoted arguments.
- **Xposed / LSPosed / Vector**
  - Legacy Xposed API 82 entry point and libxposed API 102 variant.
  - Self-process hook lab for root hiding, package hiding, screenshot flags, version spoofing, dialogs, overlays, and tracking controls. This build does not inject third-party apps.
  - Live module state with PID validation and atomic persistence.
- **Frida + device toolchain**
  - Frida server control and status checks.
  - Termux tools: `frida-tools`, `adb`, `apktool`, `jadx`, `aapt2`, `zipalign`, `apksigner`, `git`, `python`, `binutils`, `rizin`, and `llama-cpp`.
  - Real Termux command results through `PendingIntent`, including stdout, stderr, exit code, truncation flags, and timeout handling.
- **SO analysis**
  - ELF metadata, exports, imports, JNI symbols, and strings through a structured viewer.
- **AI agent**
  - OpenAI-compatible APIs, Anthropic, Hugging Face Inference, custom endpoints, and local llama.cpp.
  - API keys stored in Keystore-backed secure storage on Android.
  - Saved agent skills, bounded context/tool output, cancellation of agent/HTTP waits and privileged child processes, and approval dialogs for privileged or state-changing tools.
  - Local GGUF download from Hugging Face and `llama-server` startup on `127.0.0.1:8080`.
  - Optional publisher-provided SHA-256 verification before a downloaded GGUF replaces the final model file.
- **MCP**
  - Streamable HTTP MCP client with initialization, session headers, tool discovery, tool calls, and approval.
  - SSE/stdio definitions can be stored/exported but are not executed by this build.
  - Public agent manifests are redacted: no API keys, MCP headers, URL credentials, command arguments, or skill contents.
- **Setup and UX**
  - Device readiness screen for root, Shizuku, Termux, Xposed, AI, and toolchain state.
  - Responsive navigation and layouts for mobile and desktop.
  - Web build degrades gracefully and clearly marks native-only controls as unavailable.

## Architecture

| Layer | Technology |
|---|---|
| UI | React 19, TypeScript, Vite, Tailwind CSS 4, shadcn/ui |
| Native shell | Capacitor 9 |
| Android plugins | Java: `capacitor-privileges`, `capacitor-xposed` |
| Xposed | Legacy API 82 and libxposed API 102 |
| AI transport | Native `CapacitorHttp` on Android, Fetch on web |
| Secrets | Android Keystore via `capacitor-secure-storage-plugin` |
| Tests | Vitest, Testing Library, TypeScript, ESLint |

Important paths:

- `src/pages/Index.tsx` — dashboard and device overview.
- `src/pages/Setup.tsx` — readiness checks.
- `src/pages/Project.tsx` — Quick Functions, AI Reverse, Xposed, Frida, SO analysis, and repository tabs.
- `src/pages/Settings.tsx` — LLM, local model, skills, and MCP configuration.
- `src/lib/agentTools.ts` — agent loop, approvals, tool execution, and provider semantics.
- `src/lib/mcp.ts` — Streamable HTTP MCP client.
- `src/lib/localModel.ts` — GGUF download and llama.cpp command generation.
- `plugins/capacitor-privileges/` — root/Shizuku process bridge.
- `plugins/capacitor-xposed/` — Xposed hooks, Termux bridge, and module state.
- `scripts/prepare-android.mjs` — deterministic Capacitor Android preparation.

## Requirements

- Android 8.0+ (min SDK 26).
- Node.js 24+ and npm for development.
- JDK 21 for Android builds.
- Android SDK 37 and build-tools 37.
- Termux from F-Droid for Termux tools and local GGUF inference.
- A rooted device or Shizuku for privileged features.
- LSPosed/Vector for Xposed module features.

## Build the APK

```bash
npm ci
npm test
export JAVA_HOME=/path/to/jdk-21
export ANDROID_HOME=/path/to/android-sdk
export ANDROID_SDK_ROOT="$ANDROID_HOME"
npm run android:apk
```

Debug APK:

```text
android/app/build/outputs/apk/debug/app-debug.apk
```

The debug APK is signed with the local debug key. For a production release, create `android/key.properties` and `android/release.jks` as described in `android/app/build.gradle`, then run:

```bash
npm run android:release
```

Never commit `key.properties`, `release.jks`, `.env`, API keys, or model files.

## Xposed variants

Legacy API 82 is the default:

```bash
npm run xposed:legacy
npm run android:release
```

For LSPosed 2.x / Vector libxposed API 102:

```bash
npm run xposed:api102
npm run android:release
```

Switch back with `npm run xposed:legacy`. Only one entry point is packaged at a time.

## Local model setup

1. Install Termux and Termux:Tasker from F-Droid.
2. Enable `allow-external-apps=true` in `~/.termux/termux.properties`.
3. Grant DaHooker the **Run commands in Termux environment** permission.
4. Open **Settings → LLM → Local GGUF model**.
5. Install `llama.cpp`, download a GGUF, and start the local server.
6. Save the local LLM configuration when the health check passes.

The default model is Qwen2.5 1.5B Instruct Q4_K_M (about 986 MB). The server binds only to loopback and uses a 4096-token context. Large models may exceed device RAM or be killed by Android background policies.

## MCP setup

1. Open **Settings → MCP**.
2. Add a Streamable HTTP endpoint and optional headers.
3. Use **Test** to initialize the server and list tools.
4. Discovered tools are added to the AI agent and require approval before execution.

The manifest in `public/agent.json` is a static, secret-free discovery document. Settings can also download a live redacted manifest.

## Development

```bash
npm run dev
npm test
npm run android:prepare
npm run android:apk
```

`npm test` runs TypeScript, ESLint, Vitest, and the production web build.

## Verification status

The current branch passes the automated gate: TypeScript, ESLint, Vitest (6 files, 17 tests), and the production web build. Android debug packaging is verified with `apksigner`, `zipalign`, `aapt2`, plugin asset inspection, and SHA-256 hashing. The default legacy Xposed release variant also builds with R8; release APKs are unsigned because this repository does not contain a release keystore, while the debug APK is signed with the local Android debug key.

Runtime smoke coverage was repeated on the rooted `dahooker_test` AVD (Android 15 / API 35) with Mobile MCP and Chrome DevTools Protocol navigation. Home, Project, and Settings rendered without an app crash; the Project AI tab was opened and left without a stale approval dialog. Screenshots, DOM evidence, logcat, and `exit-info` were captured. Revyl cloud smoke was completed separately in Orca item 9.

Production dependency audit and Gitleaks are clean. A broad `semgrep --config auto` scan is not clean: it reports existing patterns such as console format strings, the exported launcher activity, `ProcessBuilder` call sites, and path helpers; those findings are not treated as a passing release gate.

PR #4 is merged. This follow-up addresses the remaining Cubic review findings, including cancellation state, history/tool-context bounds, MCP cleanup, native request/process handling, local-model failure cleanup, and URL redaction. PR #2 remains open until the owner confirms that the merged work supersedes it.

## Limitations

- Physical-device, Shizuku, LSPosed/Vector, Termux, Frida server, and real local-inference execution remain **NO MEDIDO**. The AVD smoke does not substitute for those device-specific checks.
- The libxposed API 102 release variant was not rebuilt in this follow-up and remains **NO MEDIDO**; the default legacy variant was built with R8.
- MCP SSE/stdio transports are configuration-only in this build.
- The Xposed module is a self-process hook lab. It intentionally returns early for every package except `com.jsxposedx.web`; third-party app injection is not implemented.
- Shizuku process execution currently uses the deprecated `newProcess()` API through reflection; a future `UserService` migration is recommended for long-lived processes.
- Stop destroys root/Shizuku child processes and aborts agent/HTTP waits. Native HTTP requests and Termux commands already dispatched may continue until their timeout because those APIs do not expose reliable cancellation.
- The community repository tab is a placeholder for external registries.
- Local inference performance depends on device RAM, CPU/GPU backend, model size, and Android power management.
- Android backup is disabled to protect credentials and private agent state.

## License

DaHooker is licensed under the [PolyForm Noncommercial License 1.0.0](https://polyformproject.org/licenses/noncommercial/1.0.0/).

Anyone may use, study, modify, and distribute DaHooker for noncommercial purposes. Commercial use requires a separate commercial license from the copyright holder. See [LICENSE](LICENSE) for the full terms.

External tools keep their own licenses; GPL components such as MobSF or objection should remain external processes unless the distribution model is compatible.
