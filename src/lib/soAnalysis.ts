/**
 * ELF / .so analysis for JsxposedX Web.
 *
 * Runs `readelf`/`nm`/`strings` (Termux `binutils` when available) through the
 * privileged shell and splits the output into the sections the UI shows:
 * ELF Info, Sections, Exports, Imports, JNI and Strings.
 */

export interface SoAnalysis {
  info: string;
  sections: string;
  exports: string;
  imports: string;
  jni: string;
  strings: string;
}

export function buildSoScript(file: string): string {
  const safe = file.replace(/'/g, `'\\''`);
  return [
    `F='${safe}'`,
    'R=/data/data/com.termux/files/usr/bin',
    'if [ -x "$R/readelf" ]; then RE="$R/readelf"; elif command -v readelf >/dev/null 2>&1; then RE=readelf; else RE=""; fi',
    'if [ -z "$RE" ]; then echo "@@@INFO"; echo "readelf no encontrado. Instala binutils en Termux: pkg install binutils"; echo "@@@SECTIONS"; echo "@@@EXPORTS"; echo "@@@IMPORTS"; echo "@@@JNI"; echo "@@@STRINGS"; exit 0; fi',
    'echo "@@@INFO"; "$RE" -h "$F" 2>&1',
    'echo "@@@SECTIONS"; "$RE" -S "$F" 2>&1',
    'echo "@@@EXPORTS"; "$RE" --dyn-syms "$F" 2>&1',
    'echo "@@@IMPORTS"; "$RE" -d "$F" 2>&1',
    'echo "@@@JNI"; "$RE" --dyn-syms "$F" 2>&1 | grep -E "JNI_OnLoad|Java_" || true',
    'echo "@@@STRINGS"; if [ -x "$R/strings" ]; then "$R/strings" "$F" 2>&1 | head -800; elif command -v strings >/dev/null 2>&1; then strings "$F" 2>&1 | head -800; else echo "strings no encontrado"; fi',
  ].join('\n');
}

export function parseSoOutput(stdout: string): SoAnalysis {
  const result: SoAnalysis = {
    info: '',
    sections: '',
    exports: '',
    imports: '',
    jni: '',
    strings: '',
  };

  const lines = stdout.split('\n');
  let current: keyof SoAnalysis | null = null;
  const buffers: Record<string, string[]> = {
    info: [],
    sections: [],
    exports: [],
    imports: [],
    jni: [],
    strings: [],
  };

  for (const line of lines) {
    const marker = line.match(/^@@@(\w+)$/);
    if (marker) {
      const key = marker[1].toLowerCase();
      if (key in buffers) {
        current = key as keyof SoAnalysis;
        continue;
      }
    }
    if (current) {
      buffers[current].push(line);
    }
  }

  for (const key of Object.keys(buffers) as Array<keyof SoAnalysis>) {
    result[key] = buffers[key].join('\n').trim();
  }

  return result;
}
