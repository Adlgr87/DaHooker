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
    expect(download).toContain('curl -fL --retry 3');
    expect(download).toContain(`${LOCAL_MODEL_DIR}/model-Q4_K_M.gguf`);
    expect(modelFileName(url)).toBe('model-Q4_K_M.gguf');

    const start = buildLocalStartCommand(url);
    expect(start).toContain('llama-server');
    expect(start).toContain('--host 127.0.0.1 --port 8080');
    expect(start).toContain('--alias local');
    expect(buildLocalStopCommand()).toContain('llama-server.pid');
  });
});
