import { useCallback, useRef, useState } from 'react';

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
  const statusesRef = useRef<Record<string, ToolStatus>>({});
  const committedStatusesRef = useRef<Record<string, ToolStatus>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [output, setOutput] = useState<Record<string, string>>({});
  const [verifying, setVerifying] = useState(false);
  const verificationCounterRef = useRef(0);
  const verificationRequestsRef = useRef<Record<string, number>>({});

  const updateStatus = useCallback((toolId: string, status: ToolStatus) => {
    statusesRef.current = { ...statusesRef.current, [toolId]: status };
    setStatuses(statusesRef.current);
  }, []);

  const runCheck = useCallback(
    async (tool: ToolDefinition, signal?: AbortSignal): Promise<boolean> => {
      if (!isNative || signal?.aborted) return false;
      if (tool.target === 'termux') {
        try {
          const result = await runInTermux(tool.check, { waitForResult: true, timeoutMs: 15_000, signal });
          return Boolean(
            result
            && !result.queued
            && result.exitCode === 0
            && (result.stdout?.trim() || result.stderr?.trim()),
          );
        } catch {
          return false;
        }
      }
      try {
        const result = await exec('sh', ['-c', tool.check], { signal });
        if (!result || result.cancelled || signal?.aborted) return false;
        return result.exitCode === 0 && (result.stdout.trim().length > 0 || result.stderr.trim().length > 0);
      } catch {
        return false;
      }
    },
    [exec, isNative, runInTermux],
  );

  const verifyOne = useCallback(
    async (tool: ToolDefinition, options: { signal?: AbortSignal } = {}): Promise<ToolStatus> => {
      if (options.signal?.aborted) return statusesRef.current[tool.id] ?? 'unknown';
      const previous = committedStatusesRef.current[tool.id]
        ?? (statusesRef.current[tool.id] === 'checking' ? 'unknown' : statusesRef.current[tool.id])
        ?? 'unknown';
      const requestId = ++verificationCounterRef.current;
      verificationRequestsRef.current[tool.id] = requestId;
      updateStatus(tool.id, 'checking');
      if (!isNative) {
        committedStatusesRef.current[tool.id] = 'unknown';
        updateStatus(tool.id, 'unknown');
        delete verificationRequestsRef.current[tool.id];
        return 'unknown';
      }
      let ok: boolean;
      try {
        ok = await runCheck(tool, options.signal);
      } catch {
        ok = false;
      }
      if (verificationRequestsRef.current[tool.id] !== requestId) {
        return statusesRef.current[tool.id] ?? previous;
      }
      if (options.signal?.aborted) {
        committedStatusesRef.current[tool.id] = previous;
        updateStatus(tool.id, previous);
        delete verificationRequestsRef.current[tool.id];
        return previous;
      }
      const status: ToolStatus = ok ? 'installed' : 'missing';
      committedStatusesRef.current[tool.id] = status;
      updateStatus(tool.id, status);
      delete verificationRequestsRef.current[tool.id];
      return status;
    },
    [isNative, runCheck, updateStatus],
  );

  const verifyAll = useCallback(async (options: { signal?: AbortSignal } = {}) => {
    setVerifying(true);
    const next: Record<string, ToolStatus> = {};
    try {
      for (const tool of TOOLS) {
        if (options.signal?.aborted) break;
        next[tool.id] = await verifyOne(tool, options);
      }
      return next;
    } finally {
      setVerifying(false);
    }
  }, [verifyOne]);

  const install = useCallback(
    async (tool: ToolDefinition, options: { signal?: AbortSignal } = {}) => {
      setBusyId(tool.id);
      try {
        let message: string;
        if (tool.target === 'termux') {
          try {
            const result = await runInTermux(tool.install, {
              waitForResult: true,
              timeoutMs: 600_000,
              signal: options.signal,
            });
            message = options.signal?.aborted
              ? 'Command cancelled.'
              : formatTermuxResult(result);
          } catch (error) {
            message = options.signal?.aborted
              ? 'Command cancelled.'
              : error instanceof Error ? error.message : 'Termux installation failed.';
          }
        } else {
          const result = await exec('sh', ['-c', tool.install], {
            timeoutMs: 600_000,
            maxOutputBytes: 2 * 1024 * 1024,
            signal: options.signal,
          });
          message = options.signal?.aborted
            ? 'Command cancelled.'
            : formatPrivilegedResult(result);
        }
        setOutput((prev) => ({ ...prev, [tool.id]: message }));
        if (options.signal?.aborted) return message;
        await verifyOne(tool, { signal: options.signal });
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
