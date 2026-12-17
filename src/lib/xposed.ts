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

/** Hooks that are simple booleans and can be toggled directly. */
export type BooleanHook =
  | 'hideRoot'
  | 'hideXposed'
  | 'removeScreenshotDetection'
  | 'removeCaptureDetection'
  | 'removeDialogs'
  | 'removeDialogsStrict'
  | 'injectTip'
  | 'algorithmicTracking';

export interface XposedConfig {
  hideRoot?: boolean;
  hideXposed?: boolean;
  removeScreenshotDetection?: boolean;
  removeCaptureDetection?: boolean;
  removeDialogs?: boolean;
  /** When true, removeDialogs blocks every dialog (risky). Default false. */
  removeDialogsStrict?: boolean;
  injectTip?: boolean;
  algorithmicTracking?: boolean;
  /** Packages hidden from the hooked process. */
  hideApps?: string[];
  /** Spoofed versionName. */
  modifiedVersion?: string;
  /** Extra packages the hooks act on (LSPosed scope is still required). */
  targets?: string[];
  /** Telemetry hosts blocked by algorithmicTracking. */
  blockedHosts?: string[];
}

export interface XposedStatusPlugin {
  detectFrameworks(): Promise<{ frameworks: FrameworkInfo[] }>;
  isPackageInstalled(options: { package: string }): Promise<{
    package: string;
    installed: boolean;
    versionName: string;
  }>;
  openApp(options: { package: string }): Promise<void>;
  openOverlaySettings(): Promise<void>;
  getState(): Promise<XposedState>;
  getConfig(): Promise<{ config: XposedConfig }>;
  setConfig(options: { config: XposedConfig }): Promise<{ sharedConfig: boolean }>;
  runInTermux(options: { command: string }): Promise<{ queued: boolean }>;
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
  async openOverlaySettings() {
    /* no-op on web */
  },
  async getState() {
    return { loaded: false, hooks: [] };
  },
  async getConfig() {
    return { config: {} };
  },
  async setConfig() {
    return { sharedConfig: false };
  },
  async runInTermux() {
    throw new Error('Termux requires the native Android app.');
  },
};

export const XposedStatus = registerPlugin<XposedStatusPlugin>('XposedStatus', {
  web: async () => xposedStatusWeb,
});
