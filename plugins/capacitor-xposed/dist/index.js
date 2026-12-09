"use strict";

Object.defineProperty(exports, "__esModule", { value: true });

const core = require("@capacitor/core");

/**
 * Web fallback for the XposedStatus plugin. On web there is no Xposed
 * framework, so detection returns an empty list and the module state is
 * "not loaded".
 */
const xposedStatusWeb = {
  async detectFrameworks() {
    return { frameworks: [] };
  },
  async isPackageInstalled() {
    return { installed: false, versionName: "" };
  },
  async openApp() {
    throw new Error("openApp requires the native Android app.");
  },
  async getState() {
    return { loaded: false, hooks: [] };
  },
  async getConfig() {
    return { config: {} };
  },
  async setConfig() {},
  async runInTermux() {
    throw new Error("Termux requires the native Android app.");
  },
};

const XposedStatusPlugin = core.registerPlugin("XposedStatus", {
  web: async () => xposedStatusWeb,
});

exports.XposedStatus = XposedStatusPlugin;
