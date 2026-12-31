#!/usr/bin/env node

/**
 * Switch the Xposed module variant:
 *   node scripts/set-xposed-api.mjs 102      → modern libxposed API 102 (LSPosed 2.x / Vector)
 *   node scripts/set-xposed-api.mjs legacy  → classic Xposed API 82 (default, MainHook)
 *
 * API 102 registers the entry class through META-INF/xposed/java_init.list;
 * the legacy API registers it through assets/xposed_init. Only one is active
 * at a time so the framework never loads both entry points.
 */

import { existsSync, mkdirSync, readFileSync, renameSync, writeFileSync } from 'fs';
import { resolve } from 'path';

const mode = process.argv[2];
if (mode !== '102' && mode !== 'legacy') {
  console.error('Usage: node scripts/set-xposed-api.mjs <102|legacy>');
  process.exit(1);
}

const root = resolve(import.meta.dirname, '..');
const plugin = resolve(root, 'plugins/capacitor-xposed/android/src/main');
const assetsDir = resolve(plugin, 'assets');
const metaDir = resolve(plugin, 'resources/META-INF/xposed');
const proguard = resolve(root, 'android/app/proguard-rules.pro');

const legacyEntry = 'com.jsxposedx.xposed.MainHook\n';
const modernEntry = 'com.jsxposedx.xposed.ModernHook\n';
const moduleProp = 'minApiVersion=102\ntargetApiVersion=102\nautoHotReload=true\n';
const scopeList = 'com.jsxposedx.web\n';

const PROGUARD_MARKER = '# libxposed API 102';
const PROGUARD_RULES = [
  PROGUARD_MARKER,
  '-keep,allowoptimization,allowobfuscation public class * extends io.github.libxposed.api.XposedModule {',
  '    public <init>();',
  '}',
  '-dontwarn io.github.libxposed.annotation.**',
  '-adaptresourcefilecontents META-INF/xposed/java_init.list',
  '',
].join('\n');

function disableModern() {
  for (const name of ['java_init.list', 'module.prop', 'scope.list']) {
    const active = resolve(metaDir, name);
    const off = `${active}.off`;
    if (existsSync(active)) {
      renameSync(active, off);
      console.log(`Disabled META-INF/xposed/${name}`);
    } else if (existsSync(off)) {
      console.log(`Already disabled: META-INF/xposed/${name}`);
    }
  }
}

function enableModern() {
  mkdirSync(metaDir, { recursive: true });
  const files = {
    'java_init.list': modernEntry,
    'module.prop': moduleProp,
    'scope.list': scopeList,
  };
  for (const [name, content] of Object.entries(files)) {
    const active = resolve(metaDir, name);
    const off = `${active}.off`;
    if (existsSync(off)) {
      renameSync(off, active);
      console.log(`Enabled META-INF/xposed/${name}`);
    } else {
      writeFileSync(active, content);
      console.log(`Wrote META-INF/xposed/${name}`);
    }
  }
}

const PROGUARD_END = '-adaptresourcefilecontents META-INF/xposed/java_init.list';

function setProguard(enabled) {
  let current = '';
  if (existsSync(proguard)) {
    current = readFileSync(proguard, 'utf8');
  }
  const has = current.includes(PROGUARD_MARKER);
  if (enabled && !has) {
    writeFileSync(proguard, `${current}${current.endsWith('\n') || current === '' ? '' : '\n'}${PROGUARD_RULES}`);
    console.log('Added libxposed ProGuard rules');
  } else if (!enabled && has) {
    const lines = current.split('\n');
    const next = [];
    let skipping = false;
    for (const line of lines) {
      if (line.startsWith(PROGUARD_MARKER)) {
        skipping = true;
        continue;
      }
      if (skipping) {
        if (line.startsWith(PROGUARD_END)) {
          skipping = false;
        }
        continue;
      }
      next.push(line);
    }
    writeFileSync(proguard, next.join('\n'));
    console.log('Removed libxposed ProGuard rules');
  }
}

if (mode === '102') {
  enableModern();
  const legacyFile = resolve(assetsDir, 'xposed_init');
  if (existsSync(legacyFile)) {
    renameSync(legacyFile, `${legacyFile}.off`);
    console.log('Disabled assets/xposed_init');
  }
  setProguard(true);
  console.log('Xposed variant: API 102 (ModernHook). Build with npm run android:release');
} else {
  disableModern();
  const legacyOff = resolve(assetsDir, 'xposed_init.off');
  if (existsSync(legacyOff)) {
    renameSync(legacyOff, resolve(assetsDir, 'xposed_init'));
    console.log('Enabled assets/xposed_init');
  } else {
    writeFileSync(resolve(assetsDir, 'xposed_init'), legacyEntry);
  }
  setProguard(false);
  console.log('Xposed variant: legacy API 82 (MainHook). Build with npm run android:release');
}
