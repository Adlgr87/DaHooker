import { useCallback, useState } from 'react';
import { Capacitor } from '@capacitor/core';

import { Privileges, type PrivilegesCheck, type PrivilegesExecResult } from '@/lib/privileges';
import { createOperationId } from '@/lib/operation';

/**
 * React binding for the native Privileges plugin (root + Shizuku).
 *
 * - `check` reports root presence and Shizuku binder/permission state.
 * - `exec` runs a command through Shizuku when available, falling back to
 *   root (`su`) and finally to the normal shell.
 * - On web, `isNative` is false and everything degrades gracefully.
 */
export function usePrivileges() {
  const isNative = Capacitor.isNativePlatform();
  const [check, setCheck] = useState<PrivilegesCheck | null>(null);
  const [busy, setBusy] = useState(false);
  const [result, setResult] = useState<PrivilegesExecResult | null>(null);
  const [error, setError] = useState<string | null>(null);

  const refresh = useCallback(async () => {
    try {
      const status = await Privileges.check();
      setCheck(status);
      setError(null);
      return status;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not check privileges');
      return null;
    }
  }, []);

  const exec = useCallback(async (
    command: string,
    args?: string[],
    options?: { timeoutMs?: number; maxOutputBytes?: number; signal?: AbortSignal },
  ) => {
    setBusy(true);
    setError(null);
    const signal = options?.signal;
    if (signal?.aborted) {
      setBusy(false);
      return null;
    }
    const operationId = signal ? createOperationId('exec') : undefined;
    const onAbort = () => {
      if (operationId) void Privileges.cancelOperation({ operationId }).catch(() => undefined);
    };
    signal?.addEventListener('abort', onAbort, { once: true });
    try {
      const output = await Privileges.exec({
        command,
        args,
        timeoutMs: options?.timeoutMs,
        maxOutputBytes: options?.maxOutputBytes,
        operationId,
      });
      setResult(output);
      return output;
    } catch (err) {
      if (signal?.aborted) return null;
      setError(err instanceof Error ? err.message : 'Execution failed');
      return null;
    } finally {
      signal?.removeEventListener('abort', onAbort);
      setBusy(false);
    }
  }, []);

  const requestShizukuPermission = useCallback(async () => {
    try {
      const outcome = await Privileges.requestShizukuPermission();
      await refresh();
      return outcome;
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not request permission');
      return null;
    }
  }, [refresh]);

  const openShizukuApp = useCallback(async () => {
    try {
      await Privileges.openShizukuApp();
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Could not open Shizuku');
    }
  }, []);

  return {
    isNative,
    check,
    busy,
    result,
    error,
    refresh,
    exec,
    requestShizukuPermission,
    openShizukuApp,
  };
}
