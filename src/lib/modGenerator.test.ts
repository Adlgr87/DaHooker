import { describe, expect, it } from 'vitest';

import {
  assertFridaScriptSyntax,
  buildFridaScript,
  buildXposedModuleProject,
  MAX_HOOKS,
  pascalCase,
  validatePackageId,
  type ModSpec,
} from '@/lib/modGenerator';

const baseSpec: ModSpec = {
  name: 'login-bypass',
  packageId: 'com.example.myhooks',
  api: 'legacy',
  summary: 'Log the login result of the target app.',
  hooks: [{ className: 'com.example.app.Login', methodName: 'check', action: 'after' }],
};

function fileMap(files: { path: string; content: string }[]): Record<string, string> {
  return Object.fromEntries(files.map((file) => [file.path, file.content]));
}

describe('validatePackageId', () => {
  it('accepts reverse-DNS ids', () => {
    expect(() => validatePackageId('com.example.myhooks')).not.toThrow();
    expect(() => validatePackageId('org.dahooker.agent')).not.toThrow();
  });

  it('rejects single segments, uppercase segments and empties', () => {
    expect(() => validatePackageId('hooks')).toThrow(/reverse-DNS/);
    expect(() => validatePackageId('com.Example.hooks')).toThrow(/reverse-DNS/);
    expect(() => validatePackageId('')).toThrow(/required/);
  });
});

describe('buildXposedModuleProject', () => {
  it('generates a legacy API 82 project with an xposed_init entry list', () => {
    const map = fileMap(buildXposedModuleProject(baseSpec));
    expect(Object.keys(map).sort()).toEqual([
      'README.md',
      'app/build.gradle',
      'app/proguard-rules.pro',
      'app/src/main/AndroidManifest.xml',
      'app/src/main/assets/xposed_init',
      'app/src/main/java/com/example/myhooks/LoginBypassHook.java',
    ]);
    expect(map['app/src/main/assets/xposed_init']).toBe('com.example.myhooks.LoginBypassHook\n');
    expect(map['app/src/main/java/com/example/myhooks/LoginBypassHook.java']).toContain(
      'implements IXposedHookLoadPackage',
    );
    expect(map['app/src/main/java/com/example/myhooks/LoginBypassHook.java']).toContain(
      '"com.example.app.Login"',
    );
    expect(map['app/src/main/java/com/example/myhooks/LoginBypassHook.java']).toContain('"check"');
    expect(map['app/build.gradle']).toContain("compileOnly 'de.robv.android.xposed:api:82'");
    expect(map['README.md']).toContain('./gradlew assembleRelease');
  });

  it('generates an api102 project with java_init.list and the R8 keep rules', () => {
    const map = fileMap(
      buildXposedModuleProject({ ...baseSpec, api: 'api102', targetPackage: 'com.target.app' }),
    );
    expect(map['app/src/main/resources/META-INF/xposed/java_init.list']).toBe(
      'com.example.myhooks.LoginBypassHook\n',
    );
    expect(map['app/src/main/resources/META-INF/xposed/scope.list']).toContain('com.target.app');
    expect(map['app/src/main/java/com/example/myhooks/LoginBypassHook.java']).toContain(
      'extends XposedModule',
    );
    expect(map['app/proguard-rules.pro']).toContain('-adaptresourcefilecontents META-INF/xposed/java_init.list');
    expect(map['app/proguard-rules.pro']).toContain('extends io.github.libxposed.api.XposedModule');
  });

  it('never emits a path that escapes the project root', () => {
    const map = fileMap(buildXposedModuleProject({ ...baseSpec, name: '../../evil' }));
    // The name is only used for the entry-class fallback and the README title;
    // every generated path stays inside the project.
    expect(Object.keys(map).every((path) => !path.includes('..'))).toBe(true);
  });

  it('refuses an empty hook list and more than the maximum', () => {
    expect(() => buildXposedModuleProject({ ...baseSpec, hooks: [] })).toThrow(/at least one/);
    const many = Array.from({ length: MAX_HOOKS + 1 }, (_, index) => ({
      className: `com.example.C${index}`,
      methodName: 'run',
    }));
    expect(() => buildXposedModuleProject({ ...baseSpec, hooks: many })).toThrow(/At most/);
  });

  it('validates hook class/method names and the api selector', () => {
    expect(() =>
      buildXposedModuleProject({
        ...baseSpec,
        hooks: [{ className: 'not a class', methodName: 'run' }],
      }),
    ).toThrow(/Java class name/);
    expect(() => buildXposedModuleProject({ ...baseSpec, api: 'api99' as ModSpec['api'] })).toThrow(
      /api must be/,
    );
  });

  it('rejects a qualified entry class instead of emitting a broken project', () => {
    expect(() =>
      buildXposedModuleProject({ ...baseSpec, entryClass: 'com.example.myhooks.MainHook' }),
    ).toThrow(/simple class name without packages/);
  });

  it('normalises a leading digit in the project name', () => {
    const files = buildXposedModuleProject({ ...baseSpec, name: '3d-hook' });
    const java = files.find((file) => file.path.endsWith('.java'));
    expect(java?.path).toBe('app/src/main/java/com/example/myhooks/_3dHookHook.java');
    expect(java?.content).toContain('public class _3dHookHook');
  });

  it('caps the total generated size so agent state cannot grow unbounded', () => {
    const padded = 'A'.repeat(900);
    const many = Array.from({ length: MAX_HOOKS }, (_, index) => ({
      className: `com.example.${padded}${index}`,
      methodName: `m${padded}${index}`,
    }));
    expect(() => buildXposedModuleProject({ ...baseSpec, hooks: many })).toThrow(/too large/);
  });

  it('hooks every overload in the api102 template', () => {
    const map = fileMap(buildXposedModuleProject({ ...baseSpec, api: 'api102' }));
    const java = map['app/src/main/java/com/example/myhooks/LoginBypassHook.java'];
    expect(java).toContain('targets.add(candidate)');
    expect(java).toContain('for (java.lang.reflect.Method target : targets)');
    expect(java).not.toContain('target = candidate; break;');
  });
});

describe('buildFridaScript', () => {
  it('wraps the script with provenance metadata', () => {
    const out = buildFridaScript('Java.perform(() => {});', 'com.target.app');
    expect(out).toContain('target: com.target.app');
    expect(out).toContain('Java.perform(() => {});');
  });

  it('refuses empty scripts, oversized scripts and missing targets', () => {
    expect(() => buildFridaScript('   ', 'com.target.app')).toThrow(/empty/);
    expect(() => buildFridaScript('x'.repeat(60_001), 'com.target.app')).toThrow(/exceeds/);
    expect(() => buildFridaScript('Java.perform(() => {});', '  ')).toThrow(/target/);
  });
});

describe('assertFridaScriptSyntax', () => {
  it('accepts a well-formed Frida script', async () => {
    await expect(
      assertFridaScriptSyntax(
        'Java.perform(function () { var Login = Java.use("com.a.Login"); Login.check.implementation = function () {}; });',
      ),
    ).resolves.toBeUndefined();
  });

  it('accepts module-style scripts with import/export', async () => {
    await expect(assertFridaScriptSyntax('import "./helper.js";\nexport const x = 1;')).resolves.toBeUndefined();
  });

  it('rejects a syntactically broken script', async () => {
    await expect(assertFridaScriptSyntax('function ({ broken')).rejects.toThrow(/syntax error/);
    await expect(assertFridaScriptSyntax('Java.perform(() => {')).rejects.toThrow(/syntax error/);
  });
});


describe('pascalCase', () => {
  it('turns kebab or snake names into entry class names', () => {
    expect(pascalCase('login-bypass')).toBe('LoginBypass');
    expect(pascalCase('hide_root')).toBe('HideRoot');
  });
});
