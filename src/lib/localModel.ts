import { httpText } from '@/lib/http';

export const DEFAULT_LOCAL_MODEL_URL =
  'https://huggingface.co/bartowski/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/Qwen2.5-1.5B-Instruct-Q4_K_M.gguf';
export const LOCAL_MODEL_BYTES = 986_048_768;
/** Hard ceiling for a single download, with headroom over the default model. */
export const LOCAL_MODEL_MAX_BYTES = 1_600_000_000;
export const LOCAL_MODEL_DIR = '/data/data/com.termux/files/home/.dahooker/models';
export const LOCAL_MODEL_PID_FILE = '/data/data/com.termux/files/home/.dahooker/llama-server.pid';
export const LOCAL_MODEL_LOG_FILE = '/data/data/com.termux/files/home/.dahooker/llama-server.log';
export const LOCAL_MODEL_BASE_URL = 'http://127.0.0.1:8080/v1';

export function shellQuote(value: string): string {
  return `'${value.replace(/'/g, `'\\''`)}'`;
}

export function modelFileName(url: string): string {
  try {
    const path = new URL(url).pathname;
    const name = path.split('/').pop() || 'model.gguf';
    return name.replace(/[^a-zA-Z0-9._-]/g, '_');
  } catch {
    return 'model.gguf';
  }
}

export function validateModelUrl(url: string): void {
  const parsed = new URL(url);
  if (parsed.protocol !== 'https:') throw new Error('Model URL must use HTTPS');
  if (!parsed.pathname.toLowerCase().endsWith('.gguf')) {
    throw new Error('Model URL must point to a .gguf file');
  }
}

export function buildLocalInstallCommand(): string {
  return 'pkg install -y llama-cpp curl coreutils';
}

export function buildLocalDownloadCommand(url: string, expectedSha256?: string): string {
  validateModelUrl(url);
  const checksum = expectedSha256?.trim().toLowerCase();
  if (!checksum) {
    throw new Error('A SHA-256 checksum is required before downloading a local model');
  }
  if (!/^[a-f0-9]{64}$/.test(checksum)) {
    throw new Error('Model checksum must be a 64-character SHA-256 hex value');
  }
  const target = `${LOCAL_MODEL_DIR}/${modelFileName(url)}`;
  const limit = LOCAL_MODEL_MAX_BYTES;
  return [
    'set -e',
    `mkdir -p ${LOCAL_MODEL_DIR}`,
    `target=${shellQuote(target)}`,
    `key=$(printf '%s' ${shellQuote(url)} | sha256sum | cut -d ' ' -f1)`,
    'part="${target}.${key}.part"',
    // --proto/--proto-redir pin every redirect hop to HTTPS. Without them curl
    // follows a 302 to http:// (or another scheme), so the checksum would vouch
    // for a payload the user never approved.
    `curl --proto '=https' --proto-redir '=https' --tlsv1.2 --connect-timeout 15 --max-time 7200 --max-filesize ${limit} -fL --retry 3 --retry-delay 2 -C - -o "$part" ${shellQuote(url)}`,
    '[ -s "$part" ] || { echo "Downloaded model is empty" >&2; exit 1; }',
    `if [ "$(stat -c %s "$part")" -gt ${limit} ]; then echo "Downloaded model exceeds the size limit" >&2; rm -f "$part"; exit 1; fi`,
    `if ! printf '%s  %s\\n' ${shellQuote(checksum)} "$part" | sha256sum -c -; then rm -f "$part"; exit 1; fi`,
    'mv "$part" "$target"',
    'ls -lh "$target"',
  ].join('\n');
}

function stopOldServerScript(): string {
  return [
    `if [ -f ${shellQuote(LOCAL_MODEL_PID_FILE)} ]; then`,
    `  oldpid=$(cat ${shellQuote(LOCAL_MODEL_PID_FILE)} 2>/dev/null || true)`,
    '  case "$oldpid" in',
    "    ''|*[!0-9]*) rm -f " + shellQuote(LOCAL_MODEL_PID_FILE) + ' ;;',
    '    *)',
    '      if [ -r "/proc/$oldpid/cmdline" ] && ',
    "        tr '\\0' '\\n' < \"/proc/$oldpid/cmdline\" 2>/dev/null | grep -Fq 'llama-server'; then",
    '        kill "$oldpid" 2>/dev/null || true',
    '        i=0',
    '        while kill -0 "$oldpid" 2>/dev/null && [ "$i" -lt 50 ]; do sleep 0.1; i=$((i + 1)); done',
    '        if kill -0 "$oldpid" 2>/dev/null; then kill -KILL "$oldpid" 2>/dev/null || true; sleep 0.2; fi',
    '        if [ -r "/proc/$oldpid/cmdline" ] && ',
    "          tr '\\0' '\\n' < \"/proc/$oldpid/cmdline\" 2>/dev/null | grep -Fq 'llama-server'; then",
    '          echo "llama-server did not stop" >&2',
    '          exit 1',
    '        else',
    '          echo stopped',
    `          rm -f ${shellQuote(LOCAL_MODEL_PID_FILE)}`,
    '        fi',
    '      else',
    '        echo "not running"',
    `        rm -f ${shellQuote(LOCAL_MODEL_PID_FILE)}`,
    '      fi',
    '      ;;',
    '  esac',
    'else',
    '  echo "not running"',
    'fi',
  ].join('\n');
}

export interface LocalServerOptions {
  /**
   * Context window in tokens. Omit it and `llama-server` uses the loaded
   * model's own default instead of a hardcoded ceiling. Values that are not a
   * sane integer are rejected rather than silently clamped.
   */
  contextTokens?: number;
}

function localContextFlag(options?: LocalServerOptions): string[] {
  const requested = options?.contextTokens;
  if (requested === undefined) return [];
  if (!Number.isInteger(requested) || requested < 256 || requested > 1_000_000) {
    throw new Error('Context size must be an integer between 256 and 1000000 tokens');
  }
  return [`-c ${requested}`];
}

export function buildLocalStartCommand(url: string, options?: LocalServerOptions): string {
  validateModelUrl(url);
  const model = `${LOCAL_MODEL_DIR}/${modelFileName(url)}`;
  return [
    'set -e',
    `mkdir -p ${LOCAL_MODEL_DIR}`,
    `if [ ! -f ${shellQuote(model)} ]; then echo "Model file not found. Download it first." >&2; exit 1; fi`,
    stopOldServerScript(),
    'i=0',
    'while curl -fsS --max-time 1 http://127.0.0.1:8080/health >/dev/null 2>&1 && [ "$i" -lt 30 ]; do sleep 0.1; i=$((i + 1)); done',
    // No hardcoded -c unless the user asked for one: llama-server then applies
    // the model's own context length.
    `nohup llama-server -m ${shellQuote(model)} --alias local --host 127.0.0.1 --port 8080 ${localContextFlag(options).join(' ')} > ${shellQuote(LOCAL_MODEL_LOG_FILE)} 2>&1 &`,
    'pid=$!',
    `printf '%s\\n' "$pid" > ${shellQuote(LOCAL_MODEL_PID_FILE)}`,
    'sleep 1',
    'if ! kill -0 "$pid" 2>/dev/null; then',
    `  cat ${shellQuote(LOCAL_MODEL_LOG_FILE)} >&2 || true`,
    `  rm -f ${shellQuote(LOCAL_MODEL_PID_FILE)}`,
    '  exit 1',
    'fi',
    `echo "llama-server started with $(basename ${shellQuote(model)})"`,
  ].join('\n');
}

export function buildLocalStopCommand(): string {
  return stopOldServerScript();
}

export async function waitForLocalServer(timeoutMs = 120_000): Promise<boolean> {
  const deadline = Date.now() + timeoutMs;
  while (Date.now() < deadline) {
    try {
      const response = await httpText('http://127.0.0.1:8080/health', { timeoutMs: 3_000 });
      if (response.ok) return true;
    } catch {
      // Server is still loading the model.
    }
    await new Promise((resolve) => setTimeout(resolve, 2_000));
  }
  return false;
}
