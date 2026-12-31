import { Capacitor, CapacitorHttp } from '@capacitor/core';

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

function abortable<T>(promise: Promise<T>, signal?: AbortSignal): Promise<T> {
  if (!signal) return promise;
  if (signal.aborted) return Promise.reject(new DOMException('Aborted', 'AbortError'));
  return new Promise<T>((resolve, reject) => {
    const onAbort = () => reject(new DOMException('Aborted', 'AbortError'));
    signal.addEventListener('abort', onAbort, { once: true });
    promise.then(resolve, reject).finally(() => signal.removeEventListener('abort', onAbort));
  });
}

function normalizeHeaders(headers: Record<string, string>): Record<string, string> {
  return Object.fromEntries(
    Object.entries(headers).map(([key, value]) => [key.toLowerCase(), value]),
  );
}

/**
 * Use Capacitor's native HTTP client on Android so local LLM endpoints work
 * without WebView mixed-content/CORS restrictions. Web uses the Fetch API.
 */
export async function httpText(
  url: string,
  options: HttpTextOptions = {},
): Promise<HttpTextResponse> {
  const method = options.method ?? 'GET';
  const timeoutMs = options.timeoutMs ?? 60_000;

  if (Capacitor.isNativePlatform()) {
    const response = await abortable(CapacitorHttp.request({
      url,
      method,
      headers: options.headers,
      data: options.body,
      responseType: 'text',
      connectTimeout: Math.min(timeoutMs, 30_000),
      readTimeout: timeoutMs,
    }), options.signal);
    const text = typeof response.data === 'string'
      ? response.data
      : response.data == null
        ? ''
        : JSON.stringify(response.data);
    return { status: response.status, ok: response.status >= 200 && response.status < 300, text, headers: normalizeHeaders(response.headers) };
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
