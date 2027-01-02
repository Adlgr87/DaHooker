/**
 * Builders for the AI "mods and hooks" generator.
 *
 * These functions are pure: the agent decides *what* to hook, these turn that
 * decision into a complete, compilable Xposed module project or a runnable
 * Frida script. Keeping them pure means the interesting parts are unit-testable
 * without a device.
 *
 * Nothing here compiles or loads the result. Building the generated module
 * needs the Android/Xposed toolchain and loading it needs LSPosed on a device;
 * both stay NO MEDIDO until exercised.
 */

export type XposedApi = 'legacy' | 'api102';

export interface HookSpec {
  className: string;
  methodName: string;
  /** When to run relative to the hooked method. Default: `before`. */
  action?: 'before' | 'after';
}

export interface ModSpec {
  name: string;
  packageId: string;
  api: XposedApi;
  entryClass?: string;
  targetPackage?: string;
  summary: string;
  hooks: HookSpec[];
}

export interface GeneratedFile {
  path: string;
  content: string;
}

export const MAX_HOOKS = 24;
export const MAX_GENERATED_FILES = 32;
export const MAX_SCRIPT_CHARS = 60_000;
/**
 * Aggregate cap so one oversized spec cannot bloat the agent state. A normal
 * module sits around 10-30 KB; this only rejects runaway input.
 */
export const MAX_PROJECT_CHARS = 60_000;

/** Simple class names (entry points) must not carry a package. */
const JAVA_IDENTIFIER = /^[A-Za-z_$][A-Za-z0-9_$]*$/;
/** Hook targets may be fully qualified, as jadx reports them. */
const JAVA_CLASS_NAME = /^([A-Za-z_$][A-Za-z0-9_$]*\.)*[A-Za-z_$][A-Za-z0-9_$]*$/;
const JAVA_PACKAGE_SEGMENT = /^[a-z][a-zA-Z0-9_]*$/;
const SAFE_FILE_PATH = /^[A-Za-z0-9._/-]+$/;

export function validatePackageId(value: string): void {
  const id = value.trim();
  if (!id) throw new Error('A Java package id is required');
  const segments = id.split('.');
  if (segments.length < 2 || segments.some((segment) => !JAVA_PACKAGE_SEGMENT.test(segment))) {
    throw new Error('Package id must be reverse-DNS, e.g. com.example.myhooks');
  }
}

export function validateClassName(value: string, label: string): void {
  const trimmed = value.trim();
  if (!trimmed) throw new Error(`${label} is required`);
  if (!JAVA_CLASS_NAME.test(trimmed)) {
    throw new Error(`${label} must be a Java class name, got "${trimmed}"`);
  }
}

/**
 * Entry points are loaded by the Xposed framework from a file that lists
 * `package.ClassName`; a qualified entry class would produce a wrong path.
 */
export function validateEntryClass(value: string): void {
  const trimmed = value.trim();
  if (!trimmed) throw new Error('entry_class is required');
  if (!JAVA_IDENTIFIER.test(trimmed)) {
    throw new Error(
      `entry_class must be a simple class name without packages, got "${trimmed}"`,
    );
  }
}

export function pascalCase(value: string): string {
  const pascal = value
    .split(/[^a-zA-Z0-9]+/)
    .filter(Boolean)
    .map((part) => part.charAt(0).toUpperCase() + part.slice(1))
    .join('');
  // Java identifiers cannot start with a digit ("3d-hook" -> "_3dHook").
  return /^[0-9]/.test(pascal) ? `_${pascal}` : pascal;
}

function normalizeSpec(spec: ModSpec): Required<Pick<ModSpec, 'name' | 'packageId' | 'api' | 'summary' | 'entryClass'>> & ModSpec {
  const name = spec.name.trim();
  if (!name) throw new Error('A module name is required');
  validatePackageId(spec.packageId);
  if (spec.api !== 'legacy' && spec.api !== 'api102') {
    throw new Error('api must be "legacy" (API 82) or "api102"');
  }
  const entryClass = spec.entryClass?.trim() || `${pascalCase(name)}Hook`;
  validateEntryClass(entryClass);
  if (spec.hooks.length === 0) throw new Error('Describe at least one method to hook');
  if (spec.hooks.length > MAX_HOOKS) throw new Error(`At most ${MAX_HOOKS} hooks per module`);
  spec.hooks.forEach((hook, index) => {
    validateClassName(hook.className, `hooks[${index}].className`);
    validateClassName(hook.methodName, `hooks[${index}].methodName`);
    if (hook.action && hook.action !== 'before' && hook.action !== 'after') {
      throw new Error(`hooks[${index}].action must be "before" or "after"`);
    }
  });
  if (spec.targetPackage) validatePackageId(spec.targetPackage);
  return { ...spec, name, packageId: spec.packageId.trim(), entryClass, summary: spec.summary.trim() };
}

function legacyEntrySource(spec: ModSpec, entryClass: string): string {
  const target = spec.targetPackage ? `"${spec.targetPackage}"` : null;
  const guard = target
    ? `if (!${target}.equals(lpparam.packageName)) return;`
    : '// No target package given: this hook applies to the module scope configured in LSPosed.';
  const calls = spec.hooks
    .map((hook, index) => {
      const phase = hook.action === 'after' ? 'afterHookedMethod' : 'beforeHookedMethod';
      return [
        `        // ${hook.className}#${hook.methodName}`,
        `        try {`,
        `            XposedBridge.hookAllMethods(`,
        `                XposedHelpers.findClass("${hook.className}", lpparam.classLoader),`,
        `                "${hook.methodName}",`,
        `                new XC_MethodHook() {`,
        `                    @Override protected void ${phase}(MethodHookParam p) throws Throwable {`,
        `                        XposedBridge.log("${entryClass} ${index + 1}: ${hook.className}#${hook.methodName}");`,
        `                        // TODO replace this log with the behaviour you want;`,
        `                        // call p.getResult()/p.setResult(...) or p.getArgs()[i]/p.args[i].`,
        `                    }`,
        `                });`,
        `        } catch (Throwable t) { XposedBridge.log("${entryClass} ${hook.className} failed: " + t.getMessage()); }`,
      ].join('\n');
    })
    .join('\n');

  return [
    `package ${spec.packageId};`,
    ``,
    `import de.robv.android.xposed.IXposedHookLoadPackage;`,
    `import de.robv.android.xposed.XC_MethodHook;`,
    `import de.robv.android.xposed.XposedBridge;`,
    `import de.robv.android.xposed.XposedHelpers;`,
    `import de.robv.android.xposed.callbacks.XC_LoadPackage.LoadPackageParam;`,
    ``,
    `/**`,
    ` * ${spec.summary || spec.name}`,
    ` *`,
    ` * Generated by the DaHooker agent. This class is registered through`,
    ` * assets/xposed_init, so a classic API 82 framework loads it.`,
    ` */`,
    `public class ${entryClass} implements IXposedHookLoadPackage {`,
    ``,
    `    private static final String TAG = "${entryClass}";`,
    ``,
    `    @Override`,
    `    public void handleLoadPackage(LoadPackageParam lpparam) throws Throwable {`,
    `        ${guard}`,
    ``,
    `${calls}`,
    `    }`,
    `}`,
    ``,
  ].join('\n');
}

function api102EntrySource(spec: ModSpec, entryClass: string): string {
  const target = spec.targetPackage ? `"${spec.targetPackage}"` : null;
  const guard = target
    ? `if (!${target}.equals(param.getPackageName())) { detach(); return; }`
    : '// No target package given: keep LSPosed scope limited to what you need.';
  const calls = spec.hooks
    .map((hook) => {
      const body =
        hook.action === 'after'
          ? [
              `                            Object result = chain.proceed();`,
              `                            android.util.Log.i(TAG, "${hook.className}#${hook.methodName} -> " + result);`,
              `                            return result;`,
            ].join('\n')
          : [
              `                            android.util.Log.i(TAG, "${hook.className}#${hook.methodName} before");`,
              `                            return chain.proceed();`,
            ].join('\n');
      return [
        `        // ${hook.className}#${hook.methodName}`,
        `        try {`,
        `            java.util.List<java.lang.reflect.Method> targets = new java.util.ArrayList<>();`,
        `            for (java.lang.reflect.Method candidate : param.getDefaultClassLoader()`,
        `                    .loadClass("${hook.className}").getDeclaredMethods()) {`,
        `                if (candidate.getName().equals("${hook.methodName}")) targets.add(candidate);`,
        `            }`,
        `            if (targets.isEmpty()) throw new NoSuchMethodException("${hook.methodName}");`,
        `            // Hook every overload: callers may invoke any of them.`,
        `            for (java.lang.reflect.Method target : targets) {`,
        `                hook(target).setExceptionMode(XposedInterface.ExceptionMode.PROTECTIVE).intercept(chain -> {`,
        `${body}`,
        `                });`,
        `            }`,
        `        } catch (Throwable t) {`,
        `            log(Log.ERROR, TAG, "${hook.className}#${hook.methodName} failed: " + t.getMessage(), t);`,
        `        }`,
      ].join('\n');
    })
    .join('\n');

  return [
    `package ${spec.packageId};`,
    ``,
    `import android.util.Log;`,
    ``,
    `import io.github.libxposed.api.XposedInterface;`,
    `import io.github.libxposed.api.XposedModule;`,
    `import io.github.libxposed.api.XposedModuleInterface.PackageLoadedParam;`,
    ``,
    `/**`,
    ` * ${spec.summary || spec.name}`,
    ` *`,
    ` * Generated by the DaHooker agent. Registered through`,
    ` * META-INF/xposed/java_init.list, which the libxposed API 102 variant packages.`,
    ` */`,
    `public class ${entryClass} extends XposedModule {`,
    ``,
    `    private static final String TAG = "${entryClass}";`,
    ``,
    `    @Override`,
    `    public void onPackageLoaded(PackageLoadedParam param) {`,
    `        ${guard}`,
    ``,
    `${calls}`,
    `    }`,
    `}`,
    ``,
  ].join('\n');
}

function manifestXml(spec: ModSpec): string {
  return [
    `<?xml version="1.0" encoding="utf-8"?>`,
    `<manifest xmlns:android="http://schemas.android.com/apk/res/android">`,
    `    <!-- LSPosed / Vector / classic Xposed module markers. -->`,
    `    <application>`,
    `        <meta-data android:name="xposedmodule" android:value="true" />`,
    `        <meta-data android:name="xposedminversion" android:value="${spec.api === 'legacy' ? 82 : 102}" />`,
    `        <meta-data android:name="xposeddescription" android:value="${spec.summary || spec.name}" />`,
    `    </application>`,
    `</manifest>`,
    ``,
  ].join('\n');
}

function gradleFile(spec: ModSpec): string {
  return [
    `plugins {`,
    `    id 'com.android.application'`,
    `}`,
    ``,
    `android {`,
    `    namespace '${spec.packageId}'`,
    `    compileSdk 37`,
    ``,
    `    defaultConfig {`,
    `        applicationId '${spec.packageId}'`,
    `        minSdk 26`,
    `        targetSdk 37`,
    `        versionCode 1`,
    `        versionName '1.0'`,
    `    }`,
    ``,
    `    buildTypes {`,
    `        release {`,
    `            minifyEnabled true`,
    `            proguardFiles getDefaultProguardFile('proguard-android-optimize.txt'), 'proguard-rules.pro'`,
    `        }`,
    `    }`,
    `}`,
    ``,
    `dependencies {`,
    spec.api === 'legacy'
      ? `    compileOnly 'de.robv.android.xposed:api:82'`
      : `    compileOnly 'io.github.libxposed:api:102.0.0'`,
    `}`,
    ``,
  ].join('\n');
}

function proguardFile(spec: ModSpec): string {
  const rules =
    spec.api === 'legacy'
      ? [`-keep class ${spec.packageId}.** { *; }`, `-dontwarn de.robv.android.xposed.**`]
      : [
          `-keep,allowoptimization,allowobfuscation public class * extends io.github.libxposed.api.XposedModule {`,
          `    public <init>();`,
          `}`,
          `-adaptresourcefilecontents META-INF/xposed/java_init.list`,
          `-dontwarn io.github.libxposed.api.**`,
          `-dontwarn io.github.libxposed.annotation.**`,
        ];
  return [`# Generated by the DaHooker agent. Keep the entry class out of R8.`, ...rules, ``].join('\n');
}

/**
 * Produce every file of a standalone Xposed module project.
 *
 * Paths are relative to the project root so they can be written verbatim.
 */
export function buildXposedModuleProject(input: ModSpec): GeneratedFile[] {
  const spec = normalizeSpec(input);
  const files: GeneratedFile[] = [];

  if (spec.api === 'legacy') {
    files.push({ path: 'app/src/main/assets/xposed_init', content: `${spec.packageId}.${spec.entryClass}\n` });
  } else {
    files.push({ path: 'app/src/main/resources/META-INF/xposed/java_init.list', content: `${spec.packageId}.${spec.entryClass}\n` });
    files.push({
      path: 'app/src/main/resources/META-INF/xposed/module.prop',
      content: `minApiVersion=102\ntargetApiVersion=102\nautoHotReload=true\n`,
    });
    files.push({
      path: 'app/src/main/resources/META-INF/xposed/scope.list',
      content: `${spec.targetPackage ? `${spec.targetPackage}\n` : '# Add the packages you scope in LSPosed.\n'}`,
    });
  }

  const javaDir = spec.packageId.split('.').join('/');
  files.push({
    path: `app/src/main/java/${javaDir}/${spec.entryClass}.java`,
    content: spec.api === 'legacy' ? legacyEntrySource(spec, spec.entryClass) : api102EntrySource(spec, spec.entryClass),
  });
  files.push({ path: 'app/src/main/AndroidManifest.xml', content: manifestXml(spec) });
  files.push({ path: 'app/build.gradle', content: gradleFile(spec) });
  files.push({ path: 'app/proguard-rules.pro', content: proguardFile(spec) });
  files.push({
    path: 'README.md',
    content: [
      `# ${spec.name}`,
      ``,
      spec.summary,
      ``,
      `- Entry class: \`${spec.packageId}.${spec.entryClass}\``,
      `- Variant: ${spec.api === 'legacy' ? 'classic Xposed API 82' : 'libxposed API 102'}`,
      spec.targetPackage ? `- Target package: \`${spec.targetPackage}\`` : '- Target package: none (uses the LSPosed scope)',
      `- Hooks: ${spec.hooks.map((hook) => `${hook.className}#${hook.methodName}`).join(', ')}`,
      ``,
      `Build:`,
      ``,
      '```bash',
      './gradlew assembleRelease',
      '```',
      ``,
      `The release APK is unsigned unless you add a signing config. Load it from LSPosed/Vector,`,
      `then force-stop and reopen the target app.`,
      ``,
      `*Generated by the DaHooker agent. Verify the hook points against a real decompilation`,
      `(jadx) before shipping — the generated bodies are logging placeholders.*`,
      ``,
    ].join('\n'),
  });

  if (files.length > MAX_GENERATED_FILES) {
    throw new Error(`Generated project exceeds ${MAX_GENERATED_FILES} files`);
  }
  const totalChars = files.reduce((sum, file) => sum + file.content.length, 0);
  if (totalChars > MAX_PROJECT_CHARS) {
    throw new Error(
      `Generated project is too large (${totalChars} chars, max ${MAX_PROJECT_CHARS})`,
    );
  }
  for (const file of files) {
    if (!SAFE_FILE_PATH.test(file.path) || file.path.includes('..')) {
      throw new Error(`Unsafe generated path: ${file.path}`);
    }
  }
  return files;
}

/**
 * Syntax-check a Frida script before it is stored.
 *
 * Frida accepts both plain scripts and module-style scripts, so the input is
 * parsed as a script first and retried as a module. `acorn` is imported
 * dynamically to keep it out of the initial bundle.
 */
export async function assertFridaScriptSyntax(script: string): Promise<void> {
  const acorn = await import('acorn');
  try {
    acorn.parse(script, { ecmaVersion: 'latest', sourceType: 'script', allowHashBang: true });
    return;
  } catch {
    // Retry below as a module: Frida scripts sometimes use import/export.
  }
  try {
    acorn.parse(script, { ecmaVersion: 'latest', sourceType: 'module' });
  } catch (error) {
    const message = error instanceof Error ? error.message : String(error);
    throw new Error(`The Frida script has a syntax error: ${message}`, { cause: error });
  }
}

/**
 * Frida hook script scaffold: wraps a user/agent authored script with the
 * metadata the tool reports back, and refuses oversized input.
 */
export function buildFridaScript(raw: string, target: string): string {
  const script = raw.trim();
  if (!script) throw new Error('The Frida script is empty');
  if (script.length > MAX_SCRIPT_CHARS) {
    throw new Error(`The Frida script exceeds ${MAX_SCRIPT_CHARS} characters`);
  }
  const trimmedTarget = target.trim();
  if (!trimmedTarget) throw new Error('A target package name or pid is required');
  return [
    `// DaHooker agent-generated Frida hook`,
    `// target: ${trimmedTarget}`,
    `// Generated: ${new Date().toISOString()}`,
    ``,
    script,
    ``,
  ].join('\n');
}
