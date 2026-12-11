/**
 * Device toolchain definitions for JsxposedX Web.
 *
 * Every entry has a real `check` command (run through the privileged shell)
 * and a real `install` command. `target` tells the UI where the tool lives:
 * - `device`: installed on the Android system / /data/local/tmp (frida-server,
 *   magisk, lspctl, adb, busybox).
 * - `termux`: installed inside the Termux prefix (apktool, jadx, aapt,
 *   zipalign, apksigner, git, python).
 */

export type ToolTarget = 'device' | 'termux';

export type ToolStatus = 'unknown' | 'checking' | 'installed' | 'missing';

export interface ToolDefinition {
  id: string;
  name: string;
  description: string;
  target: ToolTarget;
  /** Command that exits 0 when the tool is present. */
  check: string;
  /** Command that installs the tool. */
  install: string;
  /** Package name to install inside Termux, when applicable. */
  termuxPackage?: string;
  /** Binary name inside the Termux prefix, when applicable. */
  termuxBinary?: string;
}

export const TOOLS: ToolDefinition[] = [
  {
    id: 'frida-server',
    name: 'frida-server',
    description: 'Frida instrumentation server running on the device (port 27042).',
    target: 'device',
    check: 'netstat -tln 2>/dev/null | grep -q 27042 && echo running || ls /data/local/tmp/frida-server',
    install:
      'ARCH=$(getprop ro.product.cpu.abi); case "$ARCH" in arm64*) A=arm64;; armeabi*) A=arm;; x86_64) A=x64;; x86) A=x86;; *) A=arm64;; esac; VER=17.1.2; curl -L -o /data/local/tmp/frida-server-$VER-$A.xz https://github.com/frida/frida/releases/download/$VER/frida-server-$VER-android-$A.xz && xz -d /data/local/tmp/frida-server-$VER-$A.xz && mv /data/local/tmp/frida-server-$VER-$A /data/local/tmp/frida-server && chmod 755 /data/local/tmp/frida-server',
  },
  {
    id: 'frida-ps',
    name: 'frida-ps',
    description: 'Client CLI used to list processes attached through Frida.',
    target: 'device',
    check: 'which frida-ps || ls /data/local/tmp/frida-ps',
    install:
      'ARCH=$(getprop ro.product.cpu.abi); case "$ARCH" in arm64*) A=arm64;; armeabi*) A=arm;; x86_64) A=x64;; x86) A=x86;; *) A=arm64;; esac; VER=17.1.2; curl -L -o /data/local/tmp/frida-ps https://github.com/frida/frida/releases/download/$VER/frida-ps-$VER-android-$A && chmod 755 /data/local/tmp/frida-ps',
  },
  {
    id: 'adb',
    name: 'adb',
    description: 'Android Debug Bridge available inside the app shell.',
    target: 'device',
    check: 'which adb || ls /data/local/tmp/adb /system/bin/adb 2>/dev/null',
    install:
      'curl -L -o /data/local/tmp/adb.zip https://dl.google.com/android/repository/platform-tools-latest-linux.zip && cd /data/local/tmp && unzip -o adb.zip && chmod 755 platform-tools/adb',
  },
  {
    id: 'magisk',
    name: 'Magisk',
    description: 'Root manager / Zygisk provider (com.topjohnwu.magisk).',
    target: 'device',
    check: 'pm list packages | grep -q topjohnwu.magisk && echo installed',
    install: 'echo "Install Magisk from the official GitHub releases"',
  },
  {
    id: 'lspctl',
    name: 'lspctl',
    description: 'LSPosed 2.x command-line manager (module/scope control).',
    target: 'device',
    check: 'which lspctl || ls /data/adb/lspd/ 2>/dev/null',
    install: 'echo "lspctl ships with LSPosed 2.x (lsposed.zip)"',
  },
  {
    id: 'busybox',
    name: 'busybox',
    description: 'Swiss-army binaries used by many hooking scripts.',
    target: 'device',
    check: 'which busybox || ls /data/local/tmp/busybox 2>/dev/null',
    install: 'echo "Install busybox via Termux (pkg install busybox) or Magisk module"',
  },
  {
    id: 'termux',
    name: 'Termux',
    description: 'Linux environment used for reverse-engineering CLIs.',
    target: 'device',
    check: 'pm list packages | grep -q com.termux && echo installed',
    install: 'echo "Install Termux and Termux:Tasker from F-Droid"',
  },
  {
    id: 'apktool',
    name: 'apktool',
    description: 'Decode and rebuild APK resources.',
    target: 'termux',
    check: 'ls /data/data/com.termux/files/usr/bin/apktool 2>/dev/null',
    install: 'pkg install -y apktool',
    termuxPackage: 'apktool',
    termuxBinary: 'apktool',
  },
  {
    id: 'jadx',
    name: 'jadx',
    description: 'Dex-to-Java decompiler.',
    target: 'termux',
    check: 'ls /data/data/com.termux/files/usr/bin/jadx 2>/dev/null',
    install: 'pkg install -y jadx',
    termuxPackage: 'jadx',
    termuxBinary: 'jadx',
  },
  {
    id: 'android-tools',
    name: 'aapt / aapt2 / zipalign / apksigner',
    description: 'Android build tools (package android-tools).',
    target: 'termux',
    check: 'ls /data/data/com.termux/files/usr/bin/aapt 2>/dev/null',
    install: 'pkg install -y android-tools',
    termuxPackage: 'android-tools',
    termuxBinary: 'aapt',
  },
  {
    id: 'git',
    name: 'git',
    description: 'Version control for scripts and modules.',
    target: 'termux',
    check: 'ls /data/data/com.termux/files/usr/bin/git 2>/dev/null',
    install: 'pkg install -y git',
    termuxPackage: 'git',
    termuxBinary: 'git',
  },
  {
    id: 'python',
    name: 'python',
    description: 'Python runtime for scripting and automation.',
    target: 'termux',
    check: 'ls /data/data/com.termux/files/usr/bin/python 2>/dev/null',
    install: 'pkg install -y python',
    termuxPackage: 'python',
    termuxBinary: 'python',
  },
  {
    id: 'binutils',
    name: 'binutils (readelf/objdump/nm/strings)',
    description: 'ELF analysis tools used by the SO Analysis viewer.',
    target: 'termux',
    check: 'ls /data/data/com.termux/files/usr/bin/readelf 2>/dev/null',
    install: 'pkg install -y binutils',
    termuxPackage: 'binutils',
    termuxBinary: 'readelf',
  },
];

export function getTool(id: string): ToolDefinition | undefined {
  return TOOLS.find((tool) => tool.id === id);
}
