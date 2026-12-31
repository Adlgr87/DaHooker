import { useCallback, useState } from 'react';

import { usePrivileges } from '@/hooks/usePrivileges';
import { useXposed } from '@/hooks/useXposed';
import { TOOLS, type ToolDefinition, type ToolStatus } from '@/lib/toolchain';

/**
 * Real device-toolchain verification and installation.
 *
 * `verifyAll()` runs each tool's `check` command through the privileged shell
 * (Shizuku → root → normal). Termux tools are verified by looking for their
 * binary inside the Termux prefix (needs root/Shizuku to read the prefix).
 * `install()` runs the tool's install command, or queues it inside Termux.
 */
export function useToolchain() {
  const privileges = usePrivileges();
  const xposed = useXposed();
  const [statuses, setStatuses] = useState<Record<string, ToolStatus>>({});
  const [busyId, setBusyId] = useState<string | null>(null);
  const [output, setOutput] = useState<Record<string, string>>({});
  const [verifying, setVerifying] = useState(false);

  const runCheck = useCallback(
    async (tool: ToolDefinition, signal?: AbortSignal): Promise<boolean> => {
      const result = await privileges.exec('sh', ['-c', tool.check], { signal });
      if (!result) return false;
      return result.exitCode === 0 && (result.stdout.trim().length > 0 || result.stderr.trim().length > 0);
    },
    [privileges],
  );

  const verifyOne = useCallback(
    async (tool: ToolDefinition, signal?: AbortSignal): Promise<ToolStatus> => {
      setStatuses((prev) => ({ ...prev, [tool.id]: 'checking' }));
      if (!privileges.isNative) {
        setStatuses((prev) => ({ ...prev, [tool.id]: 'unknown' }));
        return 'unknown';
      }
      const ok = await runCheck(tool, signal);
      const status: ToolStatus = ok ? 'installed' : 'missing';
      setStatuses((prev) => ({ ...prev, [tool.id]: status }));
      return status;
    },
    [privileges.isNative, runCheck],
  );

  const verifyAll = useCallback(async (signal?: AbortSignal) => {
    setVerifying(true);
    const next: Record<string, ToolStatus> = {};
    try {
      for (const tool of TOOLS) {
        next[tool.id] = await verifyOne(tool, signal);
      }
      return next;
    } finally {
      setVerifying(false);
    }
  }, [verifyOne]);

  const install = useCallback(
    async (tool: ToolDefinition, signal?: AbortSignal) => {
      setBusyId(tool.id);
      try {
        if (tool.target === 'termux') {
          const result = await xposed.runInTermux(tool.install, {
            waitForResult: true,
            timeoutMs: 600_000,
            signal,
          });
          const message = result
            ? result.queued
              ? `Queued in Termux: ${tool.install}`
              : `exit=${result.exitCode ?? 'unknown'}\n${[result.stdout, result.stderr].filter(Boolean).join('\n').trim() || 'Command finished (no output).'}`
            : 'Could not reach Termux. Install Termux + Termux:Tasker from F-Droid.';
          setOutput((prev) => ({ ...prev, [tool.id]: message }));
          await verifyOne(tool, signal);
          return message;
        }
        const result = await privileges.exec('sh', ['-c', tool.install], {
          timeoutMs: 600_000,
          maxOutputBytes: 2 * 1024 * 1024,
          signal,
        });
        const message = result?.stdout || result?.stderr || 'Command finished (no output).';
        setOutput((prev) => ({ ...prev, [tool.id]: message }));
        await verifyOne(tool);
        return message;
      } finally {
        setBusyId(null);
      }
    },
    [privileges, xposed, verifyOne],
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
