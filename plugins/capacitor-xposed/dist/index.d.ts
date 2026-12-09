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
  injectTip?: boolean;
  removeDialogs?: boolean;
  algorithmicTracking?: boolean;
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
  runInTermux(options: { command: string }): Promise<{ queued: boolean }>;
}

export declare const XposedStatus: XposedStatusPlugin;
