---
name: dahooker-build-release
description: Build, test and package DaHooker — the npm test gate, debug APK, legacy/api102 release variants, R8/proguard rules, signing, APK verification, and the host quirks (read-only /home, JDK 21, writable GRADLE_USER_HOME/user.home) needed on this machine.
---

# Build & release

Use when asked to build, package, sign, verify or ship an APK, or when any build fails.

## Gate first

`npm test` runs `tsc --noEmit`, ESLint, Vitest and `vite build`. Never report a change as done without it passing. Current baseline: 8 test files / 24 tests.

## Debug APK

```bash
npm ci
npm run android:apk        # build + prepare-android + assembleDebug
```

Output: `android/app/build/outputs/apk/debug/app-debug.apk`, signed with the local Android debug key.

Verify it instead of trusting the exit code:

```bash
apksigner verify --print-certs android/app/build/outputs/apk/debug/app-debug.apk
zipalign -c -p 4 android/app/build/outputs/apk/debug/app-debug.apk
unzip -l android/app/build/outputs/apk/debug/app-debug.apk | grep 'assets/public'
sha256sum android/app/build/outputs/apk/debug/app-debug.apk
```

## Release and Xposed variants

The default variant is **legacy API 82** (`MainHook`, registered through `assets/xposed_init`).

```bash
npm run xposed:legacy && npm run android:release   # classic API 82
npm run xposed:api102   && npm run android:release  # libxposed API 102 (ModernHook)
```

Rules:

- Exactly one entry point is packaged at a time. Never leave both `xposed_init` and `java_init.list` active.
- api102 requires `META-INF/xposed/java_init.list`; the plugin now ships it via `resources.srcDirs` in `plugins/capacitor-xposed/android/build.gradle`.
- The libxposed R8 block (`-adaptresourcefilecontents META-INF/xposed/java_init.list` + `-keep ... extends XposedModule`) is committed in `android/app/proguard-rules.pro`, so a clean checkout keeps it.
- After an api102 release build, prove the resource shipped: `unzip -p android/app/build/outputs/apk/release/app-release-unsigned.apk META-INF/xposed/java_init.list`.
- Release is unsigned unless `android/key.properties` and `android/release.jks` exist. **Never commit either.**

## Host quirks on this machine

`/home` is mounted read-only except the bot workspace, and `/tmp` does not survive between commands. Clone into a writable directory first.

**Node version.** The project requires `^22.22.2 || ^24.15.0 || >=26` (see `engines` in `package.json`); `.nvmrc` pins it. `npm test` runs `scripts/check-node-version.mjs` first and exits with instructions instead of failing later inside Vitest with an undici error. On Node 20 do not debug the symptom — switch versions.

Android builds need a **JDK 21 toolchain**; only JDK 25 is installed system-wide. Unpack a Temurin 21 into a writable directory and point Gradle at writable state:

```bash
export JAVA_HOME=<writable>/jdk21
export ANDROID_HOME=/home/adlg/Android/Sdk
export ANDROID_SDK_ROOT="$ANDROID_HOME"
export GRADLE_USER_HOME=<writable>/gradle-home      # copy ~/.gradle there once; the real one is read-only
export JAVA_TOOL_OPTIONS='-Duser.home=<writable>/fake-home'   # AGP writes the debug keystore under ~/.android
export npm_config_cache=<writable>/npm-cache
```

**RAM.** A full build wants ~4 GB free; the measured 51-minute build on 2 GB was memory-bound. On a small machine pass `-Dorg.gradle.jvmargs=-Xmx900m -Dorg.gradle.workers.max=1`, and make sure no orphan Gradle daemon from a previous run is holding memory.

`semgrep` and `gitleaks` also need writable config/state: set `XDG_DATA_HOME`, `XDG_CONFIG_HOME` and `XDG_CACHE_HOME`.

Vitest's module cache is pinned to `node_modules/.vitest-cache` in `vite.config.ts`; without that it resolves against the nearest workspace root, which can be a read-only `$HOME`.

## After any external merge

Re-run `assembleDebug` before assuming `main` compiles. Merges here have silently dropped code before (the PR #2 merge left `XposedStatusPlugin.java` referencing a deleted parameter).
