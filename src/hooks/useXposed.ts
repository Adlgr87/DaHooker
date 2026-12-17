import { useCallback, useEffect, useState } from 'react';
import { Capacitor } from '@capacitor/core';

import {
  XposedStatus,
  type BooleanHook,
  type FrameworkInfo,
  type XposedConfig,
  type XposedState,
} from '@/lib/xposed';

/**
 * React binding for the native Xposed module and device integrations.
 *
 * - `frameworks`: installed hooking/tooling packages detected on the device.
 * - `state`: live module state written by MainHook/ModernHook.
 * - `config`: the hook configuration (shared with root when available).
 *
 * The hook refreshes once on mount (T2.2) and merges patches on save so
 * toggling one key never erases the rest.
 */
export function useXposed() {
  const isNative = Capacitor.isNativePlatform();
  const [frameworks, setFrameworks] = useState<FrameworkInfo[]>([]);
  const [state, setState] = useState<XposedState | null>(null);
  const [config, setConfigState] = useState<XposedConfig>({});
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [sharedConfig, setSharedConfig] = useState(false);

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

  useEffect(() => {
    void refresh();
  }, [refresh]);

  const saveConfig = useCallback(async (patch: Partial<XposedConfig>) => {
    setBusy(true);
    try {
      // Read-merge-write: never erase keys set by another control.
      const current = (await XposedStatus.getConfig()).config ?? {};
      const next: XposedConfig = { ...current, ...patch };
      const result = await XposedStatus.setConfig({ config: next });
      setConfigState(next);
      setSharedConfig(result?.sharedConfig ?? false);
      return true;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not save config');
      return false;
    } finally {
      setBusy(false);
    }
  }, []);

  const toggle = useCallback(
    (key: BooleanHook) => saveConfig({ [key]: !config[key] }),
    [config, saveConfig],
  );

  const setTargets = useCallback(
    (targets: string[]) => saveConfig({ targets }),
    [saveConfig],
  );

  const addTarget = useCallback(
    (pkg: string) => {
      const targets = Array.from(new Set([...(config.targets ?? []), pkg]));
      return saveConfig({ targets });
    },
    [config.targets, saveConfig],
  );

  const removeTarget = useCallback(
    (pkg: string) => {
      const targets = (config.targets ?? []).filter((item) => item !== pkg);
      return saveConfig({ targets });
    },
    [config.targets, saveConfig],
  );

  const setHideApps = useCallback(
    (hideApps: string[]) => saveConfig({ hideApps }),
    [saveConfig],
  );

  const setModifiedVersion = useCallback(
    (modifiedVersion: string) => saveConfig({ modifiedVersion }),
    [saveConfig],
  );

  const setBlockedHosts = useCallback(
    (blockedHosts: string[]) => saveConfig({ blockedHosts }),
    [saveConfig],
  );

  const isInstalled = useCallback(async (pkg: string) => {
    try {
      const result = await XposedStatus.isPackageInstalled({ package: pkg });
      return result.installed;
    } catch {
      return false;
    }
  }, []);

  const openApp = useCallback(async (pkg: string) => {
    try {
      await XposedStatus.openApp({ package: pkg });
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open app');
    }
  }, []);

  const openOverlaySettings = useCallback(async () => {
    try {
      await XposedStatus.openOverlaySettings();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open overlay settings');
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
    sharedConfig,
    refresh,
    saveConfig,
    toggle,
    setTargets,
    addTarget,
    removeTarget,
    setHideApps,
    setModifiedVersion,
    setBlockedHosts,
    isInstalled,
    openApp,
    openOverlaySettings,
    runInTermux,
  };
}
