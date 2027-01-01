import { beforeEach, describe, expect, it, vi } from 'vitest';

const native = vi.hoisted(() => ({ request: vi.fn() }));

vi.mock('@capacitor/core', () => ({
  Capacitor: { isNativePlatform: () => true },
  CapacitorHttp: { request: native.request },
  registerPlugin: () => ({
    request: native.request,
    cancel: vi.fn(),
  }),
}));

import { httpText } from '@/lib/http';

beforeEach(() => {
  native.request.mockReset();
});

describe('httpText native headers', () => {
  it('normalizes server header casing for MCP session ids', async () => {
    native.request.mockResolvedValue({
      status: 200,
      data: '{}',
      headers: { 'Mcp-Session-Id': 'session-native', 'Content-Type': 'application/json' },
    });

    const response = await httpText('https://mcp.example.test/rpc');
    expect(response.headers['mcp-session-id']).toBe('session-native');
    expect(response.headers['content-type']).toBe('application/json');
  });
});
