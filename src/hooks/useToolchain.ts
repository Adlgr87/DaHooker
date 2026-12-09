import { useCallback, useEffect, useState } from 'react';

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
    async (tool: ToolDefinition): Promise<boolean> => {
      const result = await privileges.exec('sh', ['-c', tool.check]);
      if (!result) return false;
      return result.exitCode === 0 && (result.stdout.trim().length > 0 || result.stderr.trim().length > 0);
    },
    [privileges],
  );

  const verifyOne = useCallback(
    async (tool: ToolDefinition) => {
      setStatuses((prev) => ({ ...prev, [tool.id]: 'checking' }));
      if (!privileges.isNative) {
        setStatuses((prev) => ({ ...prev, [tool.id]: 'unknown' }));
        return;
      }
      const ok = await runCheck(tool);
      setStatuses((prev) => ({ ...prev, [tool.id]: ok ? 'installed' : 'missing' }));
    },
    [privileges.isNative, runCheck],
  );

  const verifyAll = useCallback(async () => {
    setVerifying(true);
    for (const tool of TOOLS) {
      await verifyOne(tool);
    }
    setVerifying(false);
  }, [verifyOne]);

  useEffect(() => {
    if (privileges.isNative) {
      void verifyAll();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [privileges.isNative]);

  const install = useCallback(
    async (tool: ToolDefinition) => {
      setBusyId(tool.id);
      try {
        if (tool.target === 'termux') {
          const queued = await xposed.runInTermux(tool.install);
          setOutput((prev) => ({
            ...prev,
            [tool.id]: queued
              ? `Queued in Termux: ${tool.install}`
              : 'Could not reach Termux. Install Termux + Termux:Tasker from F-Droid.',
          }));
          await verifyOne(tool);
          return;
        }
        const result = await privileges.exec('sh', ['-c', tool.install]);
        setOutput((prev) => ({
          ...prev,
          [tool.id]:
            result?.stdout || result?.stderr || 'Command finished (no output).',
        }));
        await verifyOne(tool);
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
