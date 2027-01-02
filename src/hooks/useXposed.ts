import { useCallback, useRef, useState } from 'react';
import { Capacitor } from '@capacitor/core';

import { createOperationId } from '@/lib/operation';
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
  const configRef = useRef<XposedConfig>({});
  const configQueueRef = useRef<Promise<void>>(Promise.resolve());
  const pendingWritesRef = useRef(0);
  const configVersionRef = useRef(0);

  const refresh = useCallback(async () => {
    if (!isNative) return null;
    const version = configVersionRef.current;
    try {
      await configQueueRef.current;
      const [detected, moduleState, savedConfig] = await Promise.all([
        XposedStatus.detectFrameworks(),
        XposedStatus.getState(),
        XposedStatus.getConfig(),
      ]);
      setFrameworks(detected.frameworks);
      setState(moduleState);
      if (version === configVersionRef.current) {
        setConfigState(savedConfig.config ?? {});
        configRef.current = savedConfig.config ?? {};
      }
      setError(null);
      return { frameworks: detected.frameworks, state: moduleState, config: configRef.current };
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not read device state');
      return null;
    }
  }, [isNative]);

  const saveConfig = useCallback(
    (nextOrUpdater: XposedConfig | ((current: XposedConfig) => XposedConfig)) => {
      pendingWritesRef.current += 1;
      configVersionRef.current += 1;
      setBusy(true);
      setError(null);
      const task = configQueueRef.current.then(async () => {
        try {
          const next = typeof nextOrUpdater === 'function'
            ? nextOrUpdater(configRef.current)
            : nextOrUpdater;
          await XposedStatus.setConfig({ config: next });
          configRef.current = next;
          setConfigState(next);
          return true;
        } catch (err) {
          setError(err instanceof Error ? err.message : 'Could not save config');
          return false;
        } finally {
          pendingWritesRef.current -= 1;
          if (pendingWritesRef.current === 0) setBusy(false);
        }
      });
      configQueueRef.current = task.then(() => undefined, () => undefined);
      return task;
    },
    [],
  );

  const toggle = useCallback(
    async (key: keyof XposedConfig) => {
      if (key === 'hideApps' || key === 'modifiedVersion' || key === 'hookTargets') return false;
      return saveConfig((current) => ({ ...current, [key]: !current[key] }));
    },
    [saveConfig],
  );

  const updateConfig = useCallback(
    async (partial: Partial<XposedConfig>) => saveConfig((current) => ({ ...current, ...partial })),
    [saveConfig],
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

  const runInTermux = useCallback(async (
    command: string,
    options: { waitForResult?: boolean; timeoutMs?: number; signal?: AbortSignal } = {},
  ) => {
    const signal = options.signal;
    if (signal?.aborted) return null;
    const operationId = signal ? createOperationId('termux') : undefined;
    const onAbort = () => {
      if (operationId) void XposedStatus.cancelOperation({ operationId }).catch(() => undefined);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      return await XposedStatus.runInTermux({
        command,
        waitForResult: options.waitForResult,
        timeoutMs: options.timeoutMs,
        operationId,
      });
    } catch (err) {
      if (signal?.aborted) return null;
      const message = err instanceof Error ? err.message : 'Termux execution failed';
      setError(message);
      throw err instanceof Error ? err : new Error(message);
    } finally {
      signal?.removeEventListener('abort', onAbort);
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
    updateConfig,
    isInstalled,
    openApp,
    runInTermux,
  };
}
