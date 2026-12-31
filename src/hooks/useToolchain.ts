import { useCallback, useEffect, useState } from 'react';

import { usePrivileges } from '@/hooks/usePrivileges';
import { useXposed } from '@/hooks/useXposed';
import { TOOLS, type ToolDefinition, type ToolStatus } from '@/lib/toolchain';
import type { PrivilegesExecResult } from '@/lib/privileges';
import type { TermuxResult } from '@/lib/xposed';

function formatPrivilegedResult(result: PrivilegesExecResult | null): string {
  if (!result) return 'Command could not run.';
  const output = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
  return [
    `ok=${result.ok} exit=${result.exitCode} timedOut=${result.timedOut ?? false} cancelled=${result.cancelled ?? false}`,
    output || (result.ok ? 'Command finished (no output).' : 'Command failed (no output).'),
    result.truncated ? '[output truncated]' : '',
  ].filter(Boolean).join('\n');
}

function formatTermuxResult(result: TermuxResult | null): string {
  if (!result) return 'Could not reach Termux. Install Termux + Termux:Tasker from F-Droid.';
  if (result.queued) return 'Command queued in Termux.';
  const output = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
  return [
    `ok=${(result.exitCode ?? -1) === 0} exit=${result.exitCode ?? 'unknown'}`,
    output || ((result.exitCode ?? -1) === 0 ? 'Command finished (no output).' : 'Command failed (no output).'),
    result.stdoutTruncated ? '[stdout truncated]' : '',
    result.stderrTruncated ? '[stderr truncated]' : '',
  ].filter(Boolean).join('\n');
}

/**
 * Real device-toolchain verification and installation.
 *
 * Device checks run through Shizuku → root → normal. Termux checks and
 * installs run inside Termux so its private prefix and PATH are respected.
 */
export function useToolchain() {
  const privileges = usePrivileges();
  const xposed = useXposed();
  const { exec, isNative } = privileges;
  const { runInTermux } = xposed;
  const [statuses, setStatuses] = useState<Record<string, ToolStatus>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [output, setOutput] = useState<Record<string, string>>({});
  const [verifying, setVerifying] = useState(false);

  const runCheck = useCallback(
    async (tool: ToolDefinition): Promise<boolean> => {
      if (!isNative) return false;
      if (tool.target === 'termux') {
        const result = await runInTermux(tool.check, { waitForResult: true, timeoutMs: 15_000 });
        return Boolean(
          result
          && !result.queued
          && result.exitCode === 0
          && (result.stdout?.trim() || result.stderr?.trim()),
        );
      }
      const result = await exec('sh', ['-c', tool.check]);
      if (!result) return false;
      return result.exitCode === 0 && (result.stdout.trim().length > 0 || result.stderr.trim().length > 0);
    },
    [exec, isNative, runInTermux],
  );

  const verifyOne = useCallback(
    async (tool: ToolDefinition): Promise<ToolStatus> => {
      setStatuses((prev) => ({ ...prev, [tool.id]: 'checking' }));
      if (!isNative) {
        setStatuses((prev) => ({ ...prev, [tool.id]: 'unknown' }));
        return 'unknown';
      }
      const ok = await runCheck(tool);
      const status: ToolStatus = ok ? 'installed' : 'missing';
      setStatuses((prev) => ({ ...prev, [tool.id]: status }));
      return status;
    },
    [isNative, runCheck],
  );

  const verifyAll = useCallback(async () => {
    setVerifying(true);
    const next: Record<string, ToolStatus> = {};
    try {
      for (const tool of TOOLS) {
        next[tool.id] = await verifyOne(tool);
      }
      return next;
    } finally {
      setVerifying(false);
    }
  }, [verifyOne]);

  useEffect(() => {
    if (isNative) void verifyAll();
  }, [isNative, verifyAll]);

  const install = useCallback(
    async (tool: ToolDefinition, options: { signal?: AbortSignal } = {}) => {
      setBusyId(tool.id);
      try {
        let message: string;
        if (tool.target === 'termux') {
          const result = await runInTermux(tool.install, {
            waitForResult: true,
            timeoutMs: 600_000,
            signal: options.signal,
          });
          message = formatTermuxResult(result);
        } else {
          const result = await exec('sh', ['-c', tool.install], {
            timeoutMs: 600_000,
            maxOutputBytes: 2 * 1024 * 1024,
            signal: options.signal,
          });
          message = formatPrivilegedResult(result);
        }
        setOutput((prev) => ({ ...prev, [tool.id]: message }));
        await verifyOne(tool);
        return message;
      } finally {
        setBusyId(null);
      }
    },
    [runInTermux, exec, verifyOne],
  );

  return {
    statuses,
    busyId,
    output,
    verifying,
    verifyAll,
    verifyOne,
    install,
  };
}
