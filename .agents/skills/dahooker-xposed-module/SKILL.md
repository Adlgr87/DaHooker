---
name: dahooker-xposed-module
description: The DaHooker Xposed module — legacy API 82 vs libxposed API 102 variants, entry-class registration (xposed_init vs META-INF/xposed/java_init.list), R8 rules, hook surface and its limits. Read before touching capacitor-xposed, MainHook/ModernHook or the variant switch.
---

# Xposed module

`plugins/capacitor-xposed/` builds a **self-process hook lab**: it hooks DaHooker's own process (`com.jsxposedx.web`) and intentionally returns early for every other package. Third-party app injection is **not** implemented — never describe it as if it were.

## Two variants, one active at a time

| Variant | Entry class | Registered by | Command |
|---|---|---|---|
| Legacy API 82 | `MainHook` | `assets/xposed_init` | `npm run xposed:legacy` |
| libxposed API 102 | `ModernHook` | `META-INF/xposed/java_init.list` (+ `module.prop`, `scope.list`) | `npm run xposed:api102` |

`scripts/set-xposed-api.mjs` renames the inactive artefacts to `.off` and writes the active ones. Never commit an active variant's files: they are generated and gitignored. Switch back to legacy when you finish an api102 build.

## Packaging requirements for api102

- `plugins/capacitor-xposed/android/build.gradle` must keep `resources.srcDirs = ['src/main/resources']`, otherwise `java_init.list` is never packaged and `ModernHook` is silently dead.
- `android/app/proguard-rules.pro` carries the required block:

```proguard
-keep,allowoptimization,allowobfuscation public class * extends io.github.libxposed.api.XposedModule {
    public <init>();
}
-adaptresourcefilecontents META-INF/xposed/java_init.list
```

Verify after a release build: `unzip -p .../app-release-unsigned.apk META-INF/xposed/java_init.list` must print `com.jsxposedx.xposed.ModernHook`.

## State and IPC

- `getState()` reports `loaded` only when the persisted PID equals `Process.myPid()`.
- Config/state persistence: the module hooks write temp + fsync + rename; `XposedStatusPlugin.writeFile` uses `ATOMIC_MOVE` with a non-atomic fallback. Treat the plugin file as the weaker of the two.
- Termux results arrive through DaHooker's own `PendingIntent`, so the receiver cannot check the caller's UID. It is authenticated by a 128-bit random token compared in constant time. Do not weaken that comparison to `String.equals`, and do not claim the receiver is spoof-proof.

## Hook coverage limits

- Package hiding hooks the `int`-flag overloads (`getPackageInfo(String,int)`, `getInstalledPackages(int)`). On API 33+ the framework also exposes `PackageInfoFlags` overloads that are **not** hooked.
- Root hiding hooks `File.exists()` only; `access()`, `stat`, `isDirectory()` bypass it.
- The network blocklist matches `.*(ads|...).*` on hosts, which false-positives on names like `downloads` or `collective`.

When asked to strengthen any of these, say which overload/layer you are adding and what it still misses.
