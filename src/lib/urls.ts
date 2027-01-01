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
 * Redact URI tokens in free-form metadata. The match deliberately consumes
 * quotes and other delimiters so a malformed or quoted URL cannot leave a
 * credential-bearing suffix behind.
 */
export function redactManifestText(value: string): string {
  return value.replace(/\b[a-z][a-z0-9+.-]*:(?:\/\/)?[^\r\n<>"'`|]*/gi, (match) => {
    const trailing = match.match(/[)\]}.,;!?]+$/)?.[0] ?? '';
    const candidate = trailing ? match.slice(0, -trailing.length) : match;
    const whitespace = candidate.search(/\s/);
    if (whitespace >= 0) {
      const head = candidate.slice(0, whitespace);
      const tail = candidate.slice(whitespace);
      const continuesUrl = /[?#@=]/.test(tail) || /\b[a-z][a-z0-9+.-]*:/i.test(tail);
      if (!continuesUrl) {
        return `${publicServerUrl(head) ?? '[redacted-url]'}${tail}${trailing}`;
      }
    }
    return `${publicServerUrl(candidate) ?? '[redacted-url]'}${trailing}`;
  });
}

export function safeRemoteSkillName(value: string): string {
  const url = parseHttpUrl(value, 'Skill URL');
  const host = url.hostname.replace(/^www\./i, '') || 'remote-skill';
  return `remote-${host}`.replace(/[^a-zA-Z0-9.-]/g, '_').slice(0, 80);
}
