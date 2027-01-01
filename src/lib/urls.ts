function isHttpProtocol(protocol: string): boolean {
  return protocol === 'http:' || protocol === 'https:';
}

export function parseHttpUrl(value: string, label = 'URL'): URL {
  const trimmed = value.trim();
  let url: URL;
  try {
    url = new URL(trimmed);
  } catch {
    throw new Error(`${label} must be a valid absolute URL`);
  }
  if (!isHttpProtocol(url.protocol) || !url.hostname) {
    throw new Error(`${label} must use HTTP or HTTPS`);
  }
  return url;
}

/** Return only the scheme and host, never credentials, paths, queries or fragments. */
export function publicServerUrl(value?: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    if (!url.host) return null;
    return `${url.protocol}//${url.host}`;
  } catch {
    return null;
  }
}

/**
 * Redact URI tokens in free-form metadata without consuming surrounding quotes
 * or prose. Quoted query values and token-bearing suffixes stay inside the
 * redacted span so credentials cannot survive as trailing text.
 */
export function redactManifestText(value: string): string {
  const scheme = /\b[a-z][a-z0-9+.-]*:(?=\S)/gi;
  const continuation = /^\s+((?:="[^"\r\n]*"|='[^'\r\n]*'|[^\s"'`<>])+)/;
  let result = '';
  let index = 0;

  while (index < value.length) {
    scheme.lastIndex = index;
    const match = scheme.exec(value);
    if (!match) {
      result += value.slice(index);
      break;
    }

    const start = match.index;
    result += value.slice(index, start);
    let end = start + match[0].length;
    let quote: string | null = null;

    while (end < value.length) {
      const char = value[end];
      if (quote) {
        if (char === quote) quote = null;
        end += 1;
        continue;
      }
      if (char === '"' || char === "'") {
        if (value[end - 1] === '=') {
          quote = char;
          end += 1;
          continue;
        }
        break;
      }
      if (char === '\r' || char === '\n' || char === '<' || char === '>' || char === '`') break;
      if (/\s/.test(char)) {
        const next = continuation.exec(value.slice(end));
        const token = next?.[1];
        if (!token || /^[a-z][a-z0-9+.-]*:/i.test(token) || !/[?#@=]/.test(token)) break;
        end += next[0].length;
        continue;
      }
      end += 1;
    }

    const raw = value.slice(start, end);
    const trailing = raw.match(/[)\]}.,;!?]+$/)?.[0] ?? '';
    const candidate = trailing ? raw.slice(0, -trailing.length) : raw;
    const head = candidate.split(/\s/, 1)[0] ?? candidate;
    result += `${publicServerUrl(head) ?? '[redacted-url]'}${trailing}`;
    index = end;
  }

  return result;
}

export function safeRemoteSkillName(value: string): string {
  const url = parseHttpUrl(value, 'Skill URL');
  const host = url.hostname.replace(/^www\./i, '') || 'remote-skill';
  return `remote-${host}`.replace(/[^a-zA-Z0-9.-]/g, '_').slice(0, 80);
}
