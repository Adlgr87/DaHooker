import { registerPlugin } from '@capacitor/core';

/**
 * JS bridge for the native Xposed module + device integrations.
 *
 * Native side: `plugins/capacitor-xposed/android` (MainHook is loaded by
 * LSPosed/Vector via `assets/xposed_init`; XposedStatusPlugin exposes
 * detection, module state/config and Termux execution to the UI).
 */

export interface FrameworkInfo {
  label: string;
  package: string;
  versionName: string;
  versionCode: number;
}

export interface XposedState {
  loaded: boolean;
  hooks: string[];
  time?: number;
  module?: string;
}

export interface XposedConfig {
  hideRoot?: boolean;
  removeScreenshotDetection?: boolean;
  removeCaptureDetection?: boolean;
  hideXposed?: boolean;
  hideApps?: string[];
  modifiedVersion?: string;
  /** Extra packages the Xposed module should hook (in addition to DaHooker itself). */
  hookTargets?: string[];
  injectTip?: boolean;
  removeDialogs?: boolean;
  algorithmicTracking?: boolean;
}

export interface TermuxResult {
  queued: boolean;
  stdout?: string;
  stderr?: string;
  exitCode?: number;
  stdoutTruncated?: boolean;
  stderrTruncated?: boolean;
}

export interface XposedStatusPlugin {
  detectFrameworks(): Promise<{ frameworks: FrameworkInfo[] }>;
  isPackageInstalled(options: { package: string }): Promise<{
    package: string;
    installed: boolean;
    versionName: string;
  }>;
  openApp(options: { package: string }): Promise<void>;
  getState(): Promise<XposedState>;
  getConfig(): Promise<{ config: XposedConfig }>;
  setConfig(options: { config: XposedConfig }): Promise<void>;
  runInTermux(options: {
    command: string;
    waitForResult?: boolean;
    timeoutMs?: number;
    operationId?: string;
  }): Promise<TermuxResult>;
  cancelOperation(options: { operationId: string }): Promise<void>;
}

const xposedStatusWeb: XposedStatusPlugin = {
  async detectFrameworks() {
    return { frameworks: [] };
  },
  async isPackageInstalled() {
    return { package: '', installed: false, versionName: '' };
  },
  async openApp() {
    /* no-op on web */
  },
  async getState() {
    return { loaded: false, hooks: [] };
  },
  async getConfig() {
    return { config: {} };
  },
  async setConfig() {
    /* no-op on web */
  },
  async runInTermux() {
    throw new Error('Termux requires the native Android app.');
  },
  async cancelOperation() {
    throw new Error('Termux requires the native Android app.');
  },
};

export const XposedStatus = registerPlugin<XposedStatusPlugin>('XposedStatus', {
  web: async () => xposedStatusWeb,
});
