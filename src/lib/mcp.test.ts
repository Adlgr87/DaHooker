import { afterEach, describe, expect, it, vi } from 'vitest';

import type { MCPServer } from '@/lib/agentTypes';
import { HttpMCPClient } from '@/lib/mcp';

const server: MCPServer = {
  id: 'test-server',
  name: 'Test MCP',
  type: 'http',
  url: 'https://mcp.example.test/rpc',
  headers: { Authorization: 'Bearer test-secret' },
};

function jsonResponse(value: unknown, status = 200, headers: Record<string, string> = {}) {
  return new Response(JSON.stringify(value), {
    status,
    headers: { 'Content-Type': 'application/json', ...headers },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('HttpMCPClient', () => {
  it('initializes, keeps the session id, lists tools and calls a tool', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(
        { jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-06-18' } },
        200,
        { 'Mcp-Session-Id': 'session-123' },
      ))
      .mockResolvedValueOnce(new Response(null, { status: 202 }))
      .mockResolvedValueOnce(jsonResponse({
        jsonrpc: '2.0',
        id: 2,
        result: { tools: [{ name: 'read_file', description: 'Read a file', inputSchema: { type: 'object' } }] },
      }))
      .mockResolvedValueOnce(jsonResponse({
        jsonrpc: '2.0',
        id: 3,
        result: { content: [{ type: 'text', text: 'file contents' }] },
      }));
    vi.stubGlobal('fetch', fetchMock);

    const client = new HttpMCPClient(server);
    await client.initialize();
    expect(client.tools).toHaveLength(1);
    await expect(client.callTool('read_file', { path: '/tmp/a' })).resolves.toBe('file contents');

    const callRequest = JSON.parse(String(fetchMock.mock.calls[3][1]?.body)) as {
      method: string;
      params: { name: string; arguments: Record<string, string> };
    };
    expect(callRequest.method).toBe('tools/call');
    expect(callRequest.params).toEqual({ name: 'read_file', arguments: { path: '/tmp/a' } });
    expect(fetchMock.mock.calls[3][1]?.headers).toMatchObject({
      Authorization: 'Bearer test-secret',
      'Mcp-Session-Id': 'session-123',
    });
  });

  it('parses JSON-RPC responses delivered as SSE data', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(
        'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2025-06-18"}}\n\n',
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
      ))
      .mockResolvedValueOnce(new Response(null, { status: 202 }))
      .mockResolvedValueOnce(jsonResponse({ jsonrpc: '2.0', id: 2, result: { tools: [] } }));
    vi.stubGlobal('fetch', fetchMock);

    const client = new HttpMCPClient(server);
    await expect(client.initialize()).resolves.toBeUndefined();
    expect(client.tools).toEqual([]);
  });
});
