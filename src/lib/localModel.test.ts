import { execFileSync } from 'node:child_process';
import { describe, expect, it } from 'vitest';

import {
  buildLocalDownloadCommand,
  buildLocalStartCommand,
  buildLocalStopCommand,
  DEFAULT_LOCAL_MODEL_URL,
  LOCAL_MODEL_DIR,
  modelFileName,
  shellQuote,
  validateModelUrl,
} from '@/lib/localModel';

describe('local model commands', () => {
  it('quotes shell tokens without allowing command injection', () => {
    expect(shellQuote("a b'; id; echo '")).toBe(`'a b'\\''; id; echo '\\'''`);
  });

  it('accepts HTTPS GGUF URLs and rejects insecure or invalid targets', () => {
    expect(() => validateModelUrl(DEFAULT_LOCAL_MODEL_URL)).not.toThrow();
    expect(() => validateModelUrl('http://example.test/model.gguf')).toThrow(/HTTPS/);
    expect(() => validateModelUrl('https://example.test/model.zip')).toThrow(/gguf/);
  });

  it('builds resumable downloads and a loopback-only server command', () => {
    const url = 'https://huggingface.co/org/model/resolve/main/model-Q4_K_M.gguf';
    const download = buildLocalDownloadCommand(url);
    expect(download).toContain('curl -fL --retry 3 --retry-delay 2 -C - -o "$part" ' + shellQuote(url));
    expect(download).toContain('sha256sum');
    expect(download).toContain(`${LOCAL_MODEL_DIR}/model-Q4_K_M.gguf`);
    expect(modelFileName(url)).toBe('model-Q4_K_M.gguf');

    const checksum = 'a'.repeat(64);
    const verifiedDownload = buildLocalDownloadCommand(url, checksum);
    expect(verifiedDownload).toContain(`printf '%s  %s\\n' ${shellQuote(checksum)} "$part" | sha256sum -c -`);
    expect(verifiedDownload).toContain('then rm -f "$part"; exit 1; fi');
    expect(() => buildLocalDownloadCommand(url, 'bad-checksum')).toThrow(/SHA-256/);

    const start = buildLocalStartCommand(url);
    expect(start).not.toContain('&;');
    expect(start).toContain('llama-server');
    expect(start).toContain('--host 127.0.0.1 --port 8080');
    expect(start).toContain('--alias local');
    expect(start).toContain('/proc/$oldpid/cmdline');
    expect(start).toContain('http://127.0.0.1:8080/health');
    expect(buildLocalStopCommand()).toContain('llama-server.pid');
    expect(buildLocalStopCommand()).toContain('/proc/$oldpid/cmdline');
    expect(buildLocalStopCommand()).toContain('echo stopped');
    expect(buildLocalStopCommand()).toContain('echo "not running"');
    expect(buildLocalStopCommand()).toContain('echo "llama-server did not stop" >&2\n          exit 1');
    expect(start).not.toContain('grep -Fxq');
    expect(() => execFileSync('bash', ['-n', '-c', start], { stdio: 'pipe' })).not.toThrow();
    expect(() => execFileSync('bash', ['-n', '-c', buildLocalStopCommand()], { stdio: 'pipe' })).not.toThrow();
  });
});
