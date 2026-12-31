import { httpText } from '@/lib/http';

export const DEFAULT_LOCAL_MODEL_URL =
  'https://huggingface.co/bartowski/Qwen2.5-1.5B-Instruct-GGUF/resolve/main/Qwen2.5-1.5B-Instruct-Q4_K_M.gguf';
export const LOCAL_MODEL_BYTES = 986_048_768;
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
  return 'pkg install -y llama-cpp curl';
}

export function buildLocalDownloadCommand(url: string): string {
  validateModelUrl(url);
  const target = `${LOCAL_MODEL_DIR}/${modelFileName(url)}`;
  return [
    `mkdir -p ${LOCAL_MODEL_DIR}`,
    `curl -fL --retry 3 --retry-delay 2 -C - -o ${shellQuote(`${target}.part`)} ${shellQuote(url)}`,
    `mv ${shellQuote(`${target}.part`)} ${shellQuote(target)}`,
    `ls -lh ${shellQuote(target)}`,
  ].join(' && ');
}

export function buildLocalStartCommand(url: string): string {
  validateModelUrl(url);
  const model = `${LOCAL_MODEL_DIR}/${modelFileName(url)}`;
  return [
    `mkdir -p ${LOCAL_MODEL_DIR}`,
    `if [ -f ${shellQuote(LOCAL_MODEL_PID_FILE)} ]; then oldpid=$(cat ${shellQuote(LOCAL_MODEL_PID_FILE)}); kill "$oldpid" 2>/dev/null || true; fi`,
    `nohup llama-server -m ${shellQuote(model)} --alias local --host 127.0.0.1 --port 8080 -c 4096 -np 2 > ${shellQuote(LOCAL_MODEL_LOG_FILE)} 2>&1 &`,
    `echo $! > ${shellQuote(LOCAL_MODEL_PID_FILE)}`,
    `echo "llama-server started with $(basename ${shellQuote(model)})"`,
  ].join('; ');
}

export function buildLocalStopCommand(): string {
  return `if [ -f ${shellQuote(LOCAL_MODEL_PID_FILE)} ]; then kill "$(cat ${shellQuote(LOCAL_MODEL_PID_FILE)})" 2>/dev/null || true; rm -f ${shellQuote(LOCAL_MODEL_PID_FILE)}; echo stopped; else echo "not running"; fi`;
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
