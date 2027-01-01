#!/usr/bin/env node

/**
 * Ensure local DaHooker plugins are present in Capacitor generated assets.
 * Safe to run after either `scripts/prepare-android.mjs` or the official CLI.
 */

import { existsSync, readFileSync, writeFileSync } from 'fs';
import { resolve } from 'path';

const LOCAL_PLUGINS = [
  { pkg: 'capacitor-privileges', classpath: 'com.jsxposedx.privileges.PrivilegesPlugin' },
  { pkg: 'capacitor-xposed', classpath: 'com.jsxposedx.xposed.XposedStatusPlugin' },
];

const platforms = ['ios/App/App', 'android/app/src/main/assets'];

for (const platform of platforms) {
  // Resolve against the repository root, never the caller's cwd: running the
  // script from another directory used to patch a different tree (or none).
  const configPath = resolve(import.meta.dirname, '..', platform, 'capacitor.config.json');
  if (existsSync(configPath)) {
    let config;
    try {
      config = JSON.parse(readFileSync(configPath, 'utf8'));
    } catch (error) {
      console.error(`Skipping ${configPath}: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    const classList = new Set(Array.isArray(config.packageClassList) ? config.packageClassList : []);
    for (const plugin of LOCAL_PLUGINS) classList.add(plugin.classpath);
    config.packageClassList = [...classList];
    writeFileSync(configPath, `${JSON.stringify(config, null, '\t')}\n`);
    console.log(`Patched ${configPath}`);
  }

  const pluginsPath = resolve(import.meta.dirname, '..', platform, 'capacitor.plugins.json');
  if (existsSync(pluginsPath)) {
    let plugins;
    try {
      plugins = JSON.parse(readFileSync(pluginsPath, 'utf8'));
    } catch (error) {
      console.error(`Skipping ${pluginsPath}: ${error instanceof Error ? error.message : String(error)}`);
      continue;
    }
    if (!Array.isArray(plugins)) {
      console.error(`Skipping ${pluginsPath}: expected an array`);
      continue;
    }
    const byClasspath = new Map(plugins.map((plugin) => [plugin.classpath, plugin]));
    for (const plugin of LOCAL_PLUGINS) byClasspath.set(plugin.classpath, plugin);
    writeFileSync(pluginsPath, `${JSON.stringify([...byClasspath.values()], null, '\t')}\n`);
    console.log(`Patched ${pluginsPath}`);
  }
}
