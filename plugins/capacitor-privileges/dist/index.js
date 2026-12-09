"use strict";

Object.defineProperty(exports, "__esModule", { value: true });

const core = require("@capacitor/core");

/**
 * Web fallback for the Privileges plugin. On web, no privileged execution is
 * available — check() reports the "unavailable" state and exec() rejects.
 */
const privilegesWeb = {
  async check() {
    return {
      root: false,
      shizuku: false,
      shizukuRunning: false,
      shizukuPermission: "unavailable",
      sdkInt: 0,
    };
  },
  async exec() {
    throw new Error(
      "Privileges requires the native Android app (root or Shizuku)."
    );
  },
  async requestShizukuPermission() {
    return { granted: false, installed: false };
  },
  async openShizukuApp() {},
};

const PrivilegesPlugin = core.registerPlugin("Privileges", {
  web: async () => privilegesWeb,
});

exports.Privileges = PrivilegesPlugin;
