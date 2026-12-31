import { Capacitor, registerPlugin } from '@capacitor/core';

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
}

interface NativeHttpResponse {
  status: number;
  data?: unknown;
  headers?: Record<string, string>;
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

const daHookerHttpWeb: DaHookerHttpPlugin = {
  async request(options) {
    const response = await fetch(options.url, {
      method: options.method,
      headers: options.headers,
      body: options.body,
    });
    const headers: Record<string, string> = {};
    response.headers.forEach((value, key) => { headers[key.toLowerCase()] = value; });
    return { status: response.status, data: await response.text(), headers };
  },
  async cancel() {
    // The web implementation is not used; browser fetches use AbortSignal.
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
        url,
        method,
        headers: options.headers,
        body: options.body,
        connectTimeout: Math.min(timeoutMs, 30_000),
        readTimeout: timeoutMs,
      });
      const text = typeof response.data === 'string'
        ? response.data
        : response.data == null
          ? ''
          : JSON.stringify(response.data);
      return {
        status: response.status,
        ok: response.status >= 200 && response.status < 300,
        text,
        headers: response.headers ?? {},
      };
    } catch (error) {
      if (options.signal?.aborted) throw abortedError();
      throw error;
    } finally {
      options.signal?.removeEventListener('abort', onAbort);
    }
  }

  const timeoutSignal = AbortSignal.timeout(timeoutMs);
  const signal = options.signal
    ? AbortSignal.any([timeoutSignal, options.signal])
    : timeoutSignal;
  const response = await fetch(url, {
    method,
    headers: options.headers,
    body: options.body,
    signal,
  });
  const headers: Record<string, string> = {};
  response.headers.forEach((value, key) => { headers[key.toLowerCase()] = value; });
  return { status: response.status, ok: response.ok, text: await response.text(), headers };
}
