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
        { 'mCp-SeSsIoN-Id': 'session-123' },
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
      'MCP-Protocol-Version': '2025-06-18',
    });
  });

  it('parses JSON-RPC responses delivered as SSE data', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(new Response(
        'event: message\ndata: {"jsonrpc":"2.0","method":"notifications/message","params":{"level":"info","data":"loading"}}\n\n'
        + 'event: message\ndata: {"jsonrpc":"2.0","id":1,"result":{"protocolVersion":"2025-06-18"}}\n\n',
        { status: 200, headers: { 'Content-Type': 'text/event-stream' } },
      ))
      .mockResolvedValueOnce(new Response(null, { status: 202 }))
      .mockResolvedValueOnce(jsonResponse({ jsonrpc: '2.0', id: 2, result: { tools: [] } }));
    vi.stubGlobal('fetch', fetchMock);

    const client = new HttpMCPClient(server);
    await expect(client.initialize()).resolves.toBeUndefined();
    expect(client.tools).toEqual([]);
  });

  it('follows tool pagination and closes the session with protocol headers', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(
        { jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-06-18' } },
        200,
        { 'Mcp-Session-Id': 'session-456' },
      ))
      .mockResolvedValueOnce(new Response(null, { status: 202 }))
      .mockResolvedValueOnce(jsonResponse({
        jsonrpc: '2.0',
        id: 2,
        result: { tools: [{ name: 'first', inputSchema: { type: 'object' } }], nextCursor: 'page-2' },
      }))
      .mockResolvedValueOnce(jsonResponse({
        jsonrpc: '2.0',
        id: 3,
        result: { tools: [{ name: 'second', inputSchema: { type: 'object' } }] },
      }))
      .mockResolvedValueOnce(new Response(null, { status: 200 }));
    vi.stubGlobal('fetch', fetchMock);

    const client = new HttpMCPClient(server);
    await client.initialize();
    expect(client.tools.map((tool) => tool.name)).toEqual(['first', 'second']);
    expect(JSON.parse(String(fetchMock.mock.calls[3][1]?.body))).toMatchObject({
      method: 'tools/list',
      params: { cursor: 'page-2' },
    });

    await client.close();
    expect(fetchMock.mock.calls[4][1]?.method).toBe('DELETE');
    expect(fetchMock.mock.calls[4][1]?.headers).toMatchObject({
      'Mcp-Session-Id': 'session-456',
      'MCP-Protocol-Version': '2025-06-18',
    });
  });

  it('rejects array schemas and preserves remote tool names', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(
        { jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-06-18' } },
        200,
        { 'Mcp-Session-Id': 'session-schema' },
      ))
      .mockResolvedValueOnce(new Response(null, { status: 202 }))
      .mockResolvedValueOnce(jsonResponse({
        jsonrpc: '2.0',
        id: 2,
        result: {
          tools: [
            { name: ' read_file ', inputSchema: [] },
            { name: 'huge_schema', inputSchema: { type: 'object', description: 'x'.repeat(20_000) } },
          ],
        },
      }));
    vi.stubGlobal('fetch', fetchMock);

    const client = new HttpMCPClient(server);
    await client.initialize();
    expect(client.tools[0]).toMatchObject({ name: ' read_file ', inputSchema: { type: 'object' } });
    expect(client.tools[1].inputSchema).toEqual({ type: 'object', properties: {} });
  });

  it('reinitializes once after a stale-session 404 and retries the request', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse(
        { jsonrpc: '2.0', id: 1, result: { protocolVersion: '2025-06-18' } },
        200,
        { 'Mcp-Session-Id': 'old-session' },
      ))
      .mockResolvedValueOnce(new Response(null, { status: 202 }))
      .mockResolvedValueOnce(jsonResponse({ jsonrpc: '2.0', id: 2, result: { tools: [] } }))
      .mockResolvedValueOnce(new Response('gone', { status: 404 }))
      .mockResolvedValueOnce(jsonResponse(
        { jsonrpc: '2.0', id: 4, result: { protocolVersion: '2025-06-18' } },
        200,
        { 'Mcp-Session-Id': 'new-session' },
      ))
      .mockResolvedValueOnce(new Response(null, { status: 202 }))
      .mockResolvedValueOnce(jsonResponse({ jsonrpc: '2.0', id: 5, result: { tools: [] } }))
      .mockResolvedValueOnce(jsonResponse({
        jsonrpc: '2.0',
        id: 6,
        result: { content: [{ type: 'text', text: 'retried' }] },
      }));
    vi.stubGlobal('fetch', fetchMock);

    const client = new HttpMCPClient(server);
    await client.initialize();
    await expect(client.callTool('read_file', {})).resolves.toBe('retried');
    expect(fetchMock.mock.calls[7][1]?.headers).toMatchObject({ 'Mcp-Session-Id': 'new-session' });
  });
});
