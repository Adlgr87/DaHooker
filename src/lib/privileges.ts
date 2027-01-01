import { registerPlugin } from '@capacitor/core';

/**
 * JS bridge for the native `Privileges` Capacitor plugin (root + Shizuku).
 *
 * The native side lives in `plugins/capacitor-privileges/android`. This file
 * only registers the plugin proxy with Capacitor and provides a web fallback
 * so the same code runs unchanged in the browser (where no privileged
 * execution is possible).
 */

export type ShizukuPermission = 'granted' | 'denied' | 'unavailable';

export interface PrivilegesCheck {
  /** True when a `su` binary is present on the device. */
  root: boolean;
  /** True when a supported `su` invocation confirmed uid=0. */
  rootVerified?: boolean;
  /** True when the Shizuku manager package is installed. */
  shizukuInstalled?: boolean;
  /** True when the Shizuku binder is alive. */
  shizuku: boolean;
  /** Same as `shizuku`; kept for readability in the UI. */
  shizukuRunning: boolean;
  shizukuPermission: ShizukuPermission;
  sdkInt: number;
}

export type PrivilegesShell = 'shizuku' | 'root' | 'normal' | 'none';

export interface PrivilegesExecResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  exitCode: number;
  shell: PrivilegesShell;
  timedOut?: boolean;
  cancelled?: boolean;
  truncated?: boolean;
  durationMs?: number;
}

export interface PrivilegesPlugin {
  check(): Promise<PrivilegesCheck>;
  exec(options: {
    command: string;
    args?: string[];
    timeoutMs?: number;
    maxOutputBytes?: number;
    operationId?: string;
  }): Promise<PrivilegesExecResult>;
  cancelOperation(options: { operationId: string }): Promise<void>;
  requestShizukuPermission(): Promise<{
    granted: boolean;
    installed?: boolean;
    running?: boolean;
    requested?: boolean;
  }>;
  openShizukuApp(): Promise<void>;
}

const privilegesWeb: PrivilegesPlugin = {
  async check() {
    return {
      root: false,
      shizuku: false,
      shizukuRunning: false,
      shizukuPermission: 'unavailable',
      sdkInt: 0,
    };
  },
  async exec() {
    throw new Error('Privileges requires the native Android app (root or Shizuku).');
  },
  async cancelOperation() {
    throw new Error('Privileges requires the native Android app (root or Shizuku).');
  },
  async requestShizukuPermission() {
    return { granted: false, installed: false };
  },
  async openShizukuApp() {
    /* no-op on web */
  },
};

export const Privileges = registerPlugin<PrivilegesPlugin>('Privileges', {
  web: async () => privilegesWeb,
});
