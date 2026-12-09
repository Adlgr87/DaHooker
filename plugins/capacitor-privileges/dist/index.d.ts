export type ShizukuPermission = 'granted' | 'denied' | 'unavailable';

export interface PrivilegesCheck {
  /** True when a `su` binary is present on the device. */
  root: boolean;
  /** True when the Shizuku binder is alive. */
  shizuku: boolean;
  /** Same as `shizuku`, kept for readability in the UI. */
  shizukuRunning: boolean;
  /** granted | denied | unavailable */
  shizukuPermission: ShizukuPermission;
  sdkInt: number;
}

export type PrivilegesShell = 'shizuku' | 'root' | 'normal' | 'none';

export interface PrivilegesExecResult {
  ok: boolean;
  stdout: string;
  stderr: string;
  exitCode: number;
  /** Which shell actually ran the command. */
  shell: PrivilegesShell;
}

export interface PrivilegesPlugin {
  check(): Promise<PrivilegesCheck>;
  exec(options: { command: string; args?: string[] }): Promise<PrivilegesExecResult>;
  requestShizukuPermission(): Promise<{
    granted: boolean;
    installed?: boolean;
    running?: boolean;
    requested?: boolean;
  }>;
  openShizukuApp(): Promise<void>;
}

export declare const Privileges: PrivilegesPlugin;
