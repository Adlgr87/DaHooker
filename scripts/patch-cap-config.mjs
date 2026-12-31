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
  const configPath = resolve(platform, 'capacitor.config.json');
  if (existsSync(configPath)) {
    const config = JSON.parse(readFileSync(configPath, 'utf8'));
    const classList = new Set(config.packageClassList ?? []);
    for (const plugin of LOCAL_PLUGINS) classList.add(plugin.classpath);
    config.packageClassList = [...classList];
    writeFileSync(configPath, `${JSON.stringify(config, null, '\t')}\n`);
    console.log(`Patched ${configPath}`);
  }

  const pluginsPath = resolve(platform, 'capacitor.plugins.json');
  if (existsSync(pluginsPath)) {
    const plugins = JSON.parse(readFileSync(pluginsPath, 'utf8'));
    const byClasspath = new Map(plugins.map((plugin) => [plugin.classpath, plugin]));
    for (const plugin of LOCAL_PLUGINS) byClasspath.set(plugin.classpath, plugin);
    writeFileSync(pluginsPath, `${JSON.stringify([...byClasspath.values()], null, '\t')}\n`);
    console.log(`Patched ${pluginsPath}`);
  }
}
