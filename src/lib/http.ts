import { Capacitor, registerPlugin } from '@capacitor/core';
import { parseHttpUrl } from '@/lib/urls';

const MAX_RESPONSE_BYTES = 16 * 1024 * 1024;

export interface HttpTextResponse {
  status: number;
  ok: boolean;
  text: string;
  headers: Record<string, string>;
}

export interface HttpTextOptions {
  method?: string;
  headers?: Record<string, string>;
  body?: string;
  timeoutMs?: number;
  signal?: AbortSignal;
  maxResponseBytes?: number;
}

interface NativeHttpResponse {
  status: number;
  data?: unknown;
  headers?: Record<string, string>;
}

function normalizeHeaders(headers?: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers ?? {}).map(([key, value]) => [key.toLowerCase(), value]),
  );
}

interface DaHookerHttpPlugin {
  request(options: {
    requestId: string;
    url: string;
    method: string;
    headers?: Record<string, string>;
    body?: string;
    connectTimeout?: number;
    readTimeout?: number;
    maxResponseBytes?: number;
  }): Promise<NativeHttpResponse>;
  cancel(options: { requestId: string }): Promise<void>;
}

function createRequestId(): string {
  if (typeof crypto !== 'undefined' && typeof crypto.randomUUID === 'function') {
    return crypto.randomUUID();
  }
  return `http-${Date.now().toString(36)}-${Math.random().toString(36).slice(2)}`;
}

function abortedError(): DOMException {
  return new DOMException('Aborted', 'AbortError');
}

function createTimeoutSignal(timeoutMs: number, parent?: AbortSignal) {
  const controller = new AbortController();
  const timer = globalThis.setTimeout(() => controller.abort(), timeoutMs);
  const onAbort = () => controller.abort();
  if (parent?.aborted) onAbort();
  else parent?.addEventListener('abort', onAbort, { once: true });
  return {
    signal: controller.signal,
    cleanup() {
      globalThis.clearTimeout(timer);
      parent?.removeEventListener('abort', onAbort);
    },
  };
}

async function readBoundedText(response: Response, maxBytes: number): Promise<string> {
  if (!response.body) {
    const text = await response.text();
    if (text.length > maxBytes) throw new Error(`HTTP response exceeded ${maxBytes} bytes`);
    return text;
  }
  const reader = response.body.getReader();
  const decoder = new TextDecoder();
  let received = 0;
  let text = '';
  try {
    while (true) {
      const { done, value } = await reader.read();
      if (done) break;
      received += value.byteLength;
      if (received > maxBytes) {
        await reader.cancel();
        throw new Error(`HTTP response exceeded ${maxBytes} bytes`);
      }
      text += decoder.decode(value, { stream: true });
    }
    text += decoder.decode();
    return text;
  } finally {
    reader.releaseLock();
  }
}

const daHookerHttpWeb: DaHookerHttpPlugin = {
  async request(options) {
    const controller = new AbortController();
    const timer = globalThis.setTimeout(
      () => controller.abort(),
      options.readTimeout ?? 60_000,
    );
    try {
      const response = await fetch(options.url, {
        method: options.method,
        headers: options.headers,
        body: options.body,
        signal: controller.signal,
      });
      const headers: Record<string, string> = {};
      response.headers.forEach((value, key) => { headers[key.toLowerCase()] = value; });
      return {
        status: response.status,
        data: await readBoundedText(response, options.maxResponseBytes ?? MAX_RESPONSE_BYTES),
        headers,
      };
    } finally {
      globalThis.clearTimeout(timer);
    }
  },
  async cancel() {
    // Web fetches are aborted through the AbortSignal created per request.
  },
};

const DaHookerHttp = registerPlugin<DaHookerHttpPlugin>('DaHookerHttp', {
  web: async () => daHookerHttpWeb,
});

/**
 * Use DaHooker's cancellable native HTTP client on Android so local LLM
 * endpoints work without WebView mixed-content/CORS restrictions. Web uses
 * the Fetch API and its native AbortSignal cancellation.
 */
export async function httpText(
  url: string,
  options: HttpTextOptions = {},
): Promise<HttpTextResponse> {
  const method = options.method ?? 'GET';
  const timeoutMs = Math.max(1_000, Math.min(600_000, options.timeoutMs ?? 60_000));
  const maxResponseBytes = Math.max(1_024, Math.min(MAX_RESPONSE_BYTES, options.maxResponseBytes ?? MAX_RESPONSE_BYTES));
  const parsedUrl = parseHttpUrl(url, 'HTTP URL');
  const requestUrl = parsedUrl.toString();
  if (options.signal?.aborted) throw abortedError();

  if (Capacitor.isNativePlatform()) {
    const requestId = createRequestId();
    const onAbort = () => {
      void DaHookerHttp.cancel({ requestId }).catch(() => undefined);
    };
    options.signal?.addEventListener('abort', onAbort, { once: true });
    try {
      const response = await DaHookerHttp.request({
        requestId,
        url: requestUrl,
        method,
        headers: options.headers,
        body: options.body,
        connectTimeout: Math.min(timeoutMs, 30_000),
        readTimeout: timeoutMs,
        maxResponseBytes,
      });
      if (options.signal?.aborted) throw abortedError();
      const text = typeof response.data === 'string'
        ? response.data
        : response.data == null
          ? ''
          : JSON.stringify(response.data);
      return {
        status: response.status,
        ok: response.status >= 200 && response.status < 300,
        text,
        headers: normalizeHeaders(response.headers),
      };
    } catch (error) {
      if (options.signal?.aborted) throw abortedError();
      throw error;
    } finally {
      options.signal?.removeEventListener('abort', onAbort);
    }
  }

  const timeout = createTimeoutSignal(timeoutMs, options.signal);
  try {
    const response = await fetch(requestUrl, {
      method,
      headers: options.headers,
      body: options.body,
      signal: timeout.signal,
    });
    const headers: Record<string, string> = {};
    response.headers.forEach((value, key) => { headers[key.toLowerCase()] = value; });
    return {
      status: response.status,
      ok: response.ok,
      text: await readBoundedText(response, maxResponseBytes),
      headers,
    };
  } catch (error) {
    if (options.signal?.aborted) throw abortedError();
    throw error;
  } finally {
    timeout.cleanup();
  }
}
