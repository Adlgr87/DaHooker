---
name: dahooker-mod-generator
description: Generate Xposed modules and Frida hooks with the DaHooker agent — tool arguments, hook-point discovery, legacy vs api102 templates, what gets stored, and what still needs a device. Load before writing or reviewing generated mods.
---

# Mod & hook generation

Two agent tools turn a reversing finding into an artifact. Both require approval (`APPROVAL_REQUIRED_TOOLS`), because they create code that will later run inside another app.

| Tool | Output |
|---|---|
| `generate_xposed_module` | A complete gradle module project: entry class, manifest, `build.gradle`, proguard rules, entry list, README |
| `generate_frida_hook` | A runnable Frida script wrapped with provenance metadata |

## Workflow

1. **Find the hook point, do not invent it.** Use `run_termux` (`jadx -d out target.apk`) or `analyze_so` first, then name the exact class and method the decompilation shows. If you only have a guess, say so in the tool call's `summary`.
2. **Call the generator.** For a module:

```json
{
  "name": "login-bypass",
  "package_id": "com.example.myhooks",
  "api": "api102",
  "target_package": "com.target.app",
  "summary": "Log the login result.",
  "hooks_json": "[{\"className\":\"com.target.app.Login\",\"methodName\":\"check\",\"action\":\"after\"}]"
}
```

   `hooks_json` is a JSON string (the schema system only supports flat string properties). `api` is `legacy` (classic API 82) or `api102` (libxposed, LSPosed 2.x/Vector).
3. **Review what was produced.** The entry bodies are logging placeholders with a `TODO`; tell the user exactly which line to replace and what the surrounding API offers (`chain.proceed()`, `param.getResult()`/`setResult()`, `param.getArgs()[i]`).
4. **Say what was not done.** The templates themselves compile against the real API jars, but nothing here builds the user's project or loads it into LSPosed: they must export the files, build the gradle project on an Android toolchain, install the APK and scope it in LSPosed. Until that happens the module is **NO MEDIDO**.

## Pitfalls

- Class names from jadx may be fully qualified (`com.a.B$C`) or inner classes with `$`. The validator accepts both; do not strip the `$`.
- Methods are matched by name across all declared methods, so every overload gets hooked in both variants (legacy `hookAllMethods`; api102 walks the declared methods and hooks each match). Tell the user when hooking several overloads at once matters.
- `entry_class` must be a **simple** class name; the framework loads it from a list that already carries the package, so a qualified value would produce a wrong file path and a non-existent entry.
- Names are turned into the entry class with `pascalCase`, so a leading digit is made legal (`3d-hook` → `_3dHookHook`) instead of failing later with a cryptic identifier error.
- Generated projects are bounded: at most 24 hooks, 32 files and 60 000 characters in total, and a Frida script is rejected above 60 000 characters or when it does not parse.
- Frida scripts are syntax-checked with `acorn` before being stored; fix the script from the reported message rather than retrying the same text.
- Only one Xposed entry point per build: `xposed_init` (legacy) or `META-INF/xposed/java_init.list` (api102), never both.
- api102 needs `-keep ... extends XposedModule` and `-adaptresourcefilecontents META-INF/xposed/java_init.list`; the generated `proguard-rules.pro` already carries them.
- `scope.list` is only a suggestion for LSPosed; the real scope is chosen in the manager.
- Frida scripts run against the package or pid given; `frida_control` must report a running server first.

## Where artifacts live

The generated mod/script is stored in the agent state (same secure storage as skills) and listed under **Project → AI Reverse → Generated mods & Frida scripts**, where each file can be exported. Generation is deterministic given the spec — `src/lib/modGenerator.ts` builds the files and is unit-tested; extend those tests when you change the templates.
