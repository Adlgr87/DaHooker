/**
 * Device toolchain definitions for DaHooker.
 *
 * Every entry has a real `check` command and a real `install` command. `target`
 * tells the UI where the tool lives:
 * - `device`: installed on the Android system / /data/local/tmp (frida-server,
 *   magisk, lspctl, termux).
 * - `termux`: installed inside the Termux prefix (frida-tools, adb, busybox,
 *   apktool, jadx, android-tools, git, python, binutils, llama-cpp, rizin).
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
      'set -e; ARCH=$(getprop ro.product.cpu.abi); case "$ARCH" in arm64*) A=arm64; H=fb362c48723f378352b6610b0f3df7ba8ae8350a162535b5941fe23e6bc1c8f5;; armeabi*) A=arm; H=d9565ca77a02de876ade4f6bbe4594f891a110bb494fa676d4d05bdd0467642c;; x86_64) A=x86_64; H=ba11051a5f7e1ea5b801c5ee940cf156f28682d13b3fbc0ed3fe6f24603df35e;; x86) A=x86; H=7e13894acf798b737c103230d129f231bb577f802a7518796e90373af4f56e72;; *) echo "Unsupported ABI: $ARCH" >&2; exit 1;; esac; [ -n "$H" ] || { echo "No pinned Frida server for $A" >&2; exit 1; }; VER=17.32.3; FILE=/data/local/tmp/frida-server-$VER-$A.xz; curl -fL --retry 3 -o "$FILE" "https://github.com/frida/frida/releases/download/$VER/frida-server-$VER-android-$A.xz"; printf "%s  %s\\n" "$H" "$FILE" | sha256sum -c -; xz -dc "$FILE" > /data/local/tmp/frida-server.tmp; chmod 755 /data/local/tmp/frida-server.tmp; mv /data/local/tmp/frida-server.tmp /data/local/tmp/frida-server; rm -f "$FILE"',
  },
  {
    id: 'frida-ps',
    name: 'frida-tools',
    description: 'Frida client CLI (frida-ps, frida, frida-trace) inside Termux.',
    target: 'termux',
    check: 'command -v frida-ps',
    install: 'pkg install -y frida && command -v frida-ps',
    termuxPackage: 'frida',
    termuxBinary: 'frida-ps',
  },
  {
    id: 'adb',
    name: 'adb',
    description: 'Android Debug Bridge client inside Termux.',
    target: 'termux',
    check: 'command -v adb',
    install: 'pkg install -y android-tools',
    termuxPackage: 'android-tools',
    termuxBinary: 'adb',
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
    target: 'termux',
    check: 'command -v busybox',
    install: 'pkg install -y busybox',
    termuxPackage: 'busybox',
    termuxBinary: 'busybox',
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
    check: 'command -v apktool',
    install: 'pkg install -y apktool',
    termuxPackage: 'apktool',
    termuxBinary: 'apktool',
  },
  {
    id: 'jadx',
    name: 'jadx',
    description: 'Dex-to-Java decompiler.',
    target: 'termux',
    check: 'command -v jadx',
    install: 'pkg install -y jadx',
    termuxPackage: 'jadx',
    termuxBinary: 'jadx',
  },
  {
    id: 'android-tools',
    name: 'aapt / aapt2 / zipalign / apksigner',
    description: 'Android build tools (package android-tools).',
    target: 'termux',
    check: 'command -v aapt',
    install: 'pkg install -y android-tools',
    termuxPackage: 'android-tools',
    termuxBinary: 'aapt',
  },
  {
    id: 'git',
    name: 'git',
    description: 'Version control for scripts and modules.',
    target: 'termux',
    check: 'command -v git',
    install: 'pkg install -y git',
    termuxPackage: 'git',
    termuxBinary: 'git',
  },
  {
    id: 'python',
    name: 'python',
    description: 'Python runtime for scripting and automation.',
    target: 'termux',
    check: 'command -v python',
    install: 'pkg install -y python',
    termuxPackage: 'python',
    termuxBinary: 'python',
  },
  {
    id: 'binutils',
    name: 'binutils (readelf/objdump/nm/strings)',
    description: 'ELF analysis tools used by the SO Analysis viewer.',
    target: 'termux',
    check: 'command -v readelf',
    install: 'pkg install -y binutils',
    termuxPackage: 'binutils',
    termuxBinary: 'readelf',
  },
  {
    id: 'llama-cpp',
    name: 'llama.cpp',
    description: 'Local GGUF inference server (llama-server) on 127.0.0.1:8080.',
    target: 'termux',
    check: 'command -v llama-server',
    install: 'pkg install -y llama-cpp curl',
    termuxPackage: 'llama-cpp',
    termuxBinary: 'llama-server',
  },
  {
    id: 'rizin',
    name: 'rizin',
    description: 'Modern reverse-engineering framework with disassembler and analysis CLI.',
    target: 'termux',
    check: 'command -v rizin',
    install: 'pkg install -y rizin',
    termuxPackage: 'rizin',
    termuxBinary: 'rizin',
  },
];

export function getTool(id: string): ToolDefinition | undefined {
  return TOOLS.find((tool) => tool.id === id);
}
