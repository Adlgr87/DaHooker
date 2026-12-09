import { useCallback, useState } from 'react';
import { Capacitor } from '@capacitor/core';

import {
  XposedStatus,
  type FrameworkInfo,
  type XposedConfig,
  type XposedState,
} from '@/lib/xposed';

/**
 * React binding for the native Xposed module and device integrations.
 *
 * - `frameworks`: installed hooking/tooling packages detected on the device
 *   (LSPosed, Vector, Xposed, EdXposed, Magisk, KernelSU, APatch, Zygisk,
 *   Shizuku, Termux, Frida).
 * - `state`: live module state written by MainHook when LSPosed/Vector loads
 *   this app.
 * - `config`: the hook configuration; written to the app's files dir where the
 *   hook reads it.
 */
export function useXposed() {
  const isNative = Capacitor.isNativePlatform();
  const [frameworks, setFrameworks] = useState<FrameworkInfo[]>([]);
  const [state, setState] = useState<XposedState | null>(null);
  const [config, setConfigState] = useState<XposedConfig>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    if (!isNative) return null;
    try {
      const [detected, moduleState, savedConfig] = await Promise.all([
        XposedStatus.detectFrameworks(),
        XposedStatus.getState(),
        XposedStatus.getConfig(),
      ]);
      setFrameworks(detected.frameworks);
      setState(moduleState);
      setConfigState(savedConfig.config ?? {});
      setError(null);
      return detected;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read device state');
      return null;
    }
  }, [isNative]);

  const saveConfig = useCallback(
    async (next: XposedConfig) => {
      setBusy(true);
      try {
        await XposedStatus.setConfig({ config: next });
        setConfigState(next);
        return true;
      } catch (err) {
        setError(err instanceof Error ? err.message : 'Could not save config');
        return false;
      } finally {
        setBusy(false);
      }
    },
    [],
  );

  const toggle = useCallback(
    async (key: keyof XposedConfig) => {
      const next: XposedConfig = { ...config, [key]: !config[key] };
      return saveConfig(next);
    },
    [config, saveConfig],
  );

  const isInstalled = useCallback(
    async (pkg: string) => {
      try {
        const result = await XposedStatus.isPackageInstalled({ package: pkg });
        return result.installed;
      } catch {
        return false;
      }
    },
    [],
  );

  const openApp = useCallback(async (pkg: string) => {
    try {
      await XposedStatus.openApp({ package: pkg });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open app');
    }
  }, []);

  const runInTermux = useCallback(async (command: string) => {
    try {
      await XposedStatus.runInTermux({ command });
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Termux execution failed');
      return false;
    }
  }, []);

  return {
    isNative,
    frameworks,
    state,
    config,
    busy,
    error,
    refresh,
    saveConfig,
    toggle,
    isInstalled,
    openApp,
    runInTermux,
  };
}
