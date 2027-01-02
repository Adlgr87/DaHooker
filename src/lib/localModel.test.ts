import { execFileSync, spawn, spawnSync } from 'node:child_process';
import { existsSync, mkdirSync, mkdtempSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { describe, expect, it } from 'vitest';

import {
  buildLocalDownloadCommand,
  buildLocalStartCommand,
  buildLocalStopCommand,
  DEFAULT_LOCAL_MODEL_URL,
  LOCAL_MODEL_DIR,
  LOCAL_MODEL_MAX_BYTES,
  LOCAL_MODEL_PID_FILE,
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

  it('builds resumable downloads and a loopback-only server command', async () => {
    const url = 'https://huggingface.co/org/model/resolve/main/model-Q4_K_M.gguf';
    const checksum = 'a'.repeat(64);
    const download = buildLocalDownloadCommand(url, checksum);
    expect(download).toContain(
      `curl --proto '=https' --proto-redir '=https' --tlsv1.2 --connect-timeout 15 --max-time 7200 --max-filesize ${LOCAL_MODEL_MAX_BYTES} -fL --retry 3 --retry-delay 2 -C - -o "$part" ` +
        shellQuote(url),
    );
    expect(download).toContain('sha256sum');
    expect(download).toContain(`${LOCAL_MODEL_DIR}/model-Q4_K_M.gguf`);
    expect(download).toContain('stat -c %s "$part"');
    expect(modelFileName(url)).toBe('model-Q4_K_M.gguf');

    const verifiedDownload = download;
    expect(verifiedDownload).toContain(`printf '%s  %s\\n' ${shellQuote(checksum)} "$part" | sha256sum -c -`);
    expect(() => buildLocalDownloadCommand(url)).toThrow(/SHA-256/);
    expect(() => buildLocalDownloadCommand(url, 'bad-checksum')).toThrow(/SHA-256/);

    const start = buildLocalStartCommand(url);
    expect(start).not.toContain('&;');
    expect(start).toContain('Model file not found');
    expect(start).toContain('llama-server');
    expect(start).toContain('--host 127.0.0.1 --port 8080');
    expect(start).toContain('--alias local');
    expect(start).toContain('/proc/$oldpid/cmdline');
    expect(start).toContain('http://127.0.0.1:8080/health');
    expect(buildLocalStopCommand()).toContain('llama-server.pid');
    expect(buildLocalStopCommand()).toContain('/proc/$oldpid/cmdline');
    expect(buildLocalStopCommand()).toContain('echo stopped');
    expect(buildLocalStopCommand()).toContain('echo "not running"');
    expect(start).not.toContain('grep -Fxq');
    // No hardcoded context: llama-server applies the model's own default.
    expect(start).not.toContain('-c 4096');
    expect(() => execFileSync('bash', ['-n', '-c', start], { stdio: 'pipe' })).not.toThrow();
    expect(() => execFileSync('bash', ['-n', '-c', buildLocalStopCommand()], { stdio: 'pipe' })).not.toThrow();

    const sized = buildLocalStartCommand(url, { contextTokens: 32_768 });
    expect(sized).toContain('-c 32768');
    expect(() => buildLocalStartCommand(url, { contextTokens: 10 })).toThrow(/between 256/);
    expect(() => buildLocalStartCommand(url, { contextTokens: 1.5 })).toThrow(/between 256/);

    const root = mkdtempSync(join(tmpdir(), 'dahooker-local-model-'));
    let fakeServer: ReturnType<typeof spawn> | undefined;
    try {
      const bin = join(root, 'bin');
      const models = join(root, 'models');
      mkdirSync(bin);
      mkdirSync(models);
      const curl = join(bin, 'curl');
      writeFileSync(curl, `#!/bin/sh
out=
while [ "$#" -gt 0 ]; do
  if [ "$1" = "-o" ]; then shift; out=$1; fi
  shift
done
printf 'model-bytes' > "$out"
`, { mode: 0o755 });

      const finalModel = join(models, modelFileName(url));
      writeFileSync(finalModel, 'original-model');
      const downloadFailure = spawnSync('bash', ['-c', verifiedDownload.replaceAll(LOCAL_MODEL_DIR, models)], {
        env: { ...process.env, PATH: `${bin}:${process.env.PATH ?? ''}` },
        encoding: 'utf8',
      });
      expect(downloadFailure.error).toBeUndefined();
      expect(downloadFailure.status).not.toBe(0);
      expect(readFileSync(finalModel, 'utf8')).toBe('original-model');
      expect(readdirSync(models).filter((name) => name.endsWith('.part'))).toEqual([]);
      expect(readdirSync(models).filter((name) => name.endsWith('.gguf'))).toEqual([modelFileName(url)]);

      const pidFile = join(root, 'llama-server.pid');
      fakeServer = spawn('bash', ['-c', 'exec -a llama-server sleep 30'], { stdio: 'ignore' });
      const fakePid = fakeServer.pid;
      if (!fakePid) throw new Error('Could not start fake llama-server');
      for (let attempt = 0; attempt < 50; attempt += 1) {
        try {
          if (readFileSync(`/proc/${fakePid}/cmdline`).includes('llama-server')) break;
        } catch {
          // Wait for exec to replace the shell command line.
        }
        await new Promise((resolve) => setTimeout(resolve, 10));
      }
      writeFileSync(pidFile, `${fakePid}\n`);
      const stopFailureScript = [
        'kill() { return 0; }',
        'sleep() { :; }',
        buildLocalStopCommand().replaceAll(LOCAL_MODEL_PID_FILE, pidFile),
      ].join('\n');
      const stopFailure = spawnSync('bash', ['-c', stopFailureScript], { encoding: 'utf8' });
      expect(stopFailure.error).toBeUndefined();
      expect(stopFailure.status).not.toBe(0);
      expect(existsSync(pidFile)).toBe(true);
      expect(stopFailure.stderr).toContain('llama-server did not stop');
    } finally {
      fakeServer?.kill('SIGKILL');
      rmSync(root, { recursive: true, force: true });
    }
  });
});
