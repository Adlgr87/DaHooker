import type { MCPServer } from '@/lib/agentTypes';
import { httpText } from '@/lib/http';

export interface MCPToolDefinition {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
}

interface RPCResponse {
  jsonrpc?: string;
  id?: string | number;
  result?: unknown;
  error?: { code?: number; message?: string };
}

function parseRpcBody(body: string): RPCResponse {
  const trimmed = body.trim();
  if (!trimmed) return {};
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return JSON.parse(trimmed) as RPCResponse;
  }
  const payloads = trimmed
    .split(/\r?\n/)
    .filter((line) => line.startsWith('data:'))
    .map((line) => line.slice(5).trim())
    .filter(Boolean);
  for (const payload of payloads) {
    try {
      return JSON.parse(payload) as RPCResponse;
    } catch {
      // Keep scanning for the JSON-RPC response event.
    }
  }
  throw new Error('MCP server returned an unreadable response');
}

function resultText(result: unknown): string {
  if (typeof result === 'string') return result;
  if (!result || typeof result !== 'object') return JSON.stringify(result ?? '');
  const record = result as Record<string, unknown>;
  if (Array.isArray(record.content)) {
    return record.content.map((item) => {
      if (typeof item === 'string') return item;
      if (item && typeof item === 'object' && 'text' in item) {
        return String((item as { text?: unknown }).text ?? '');
      }
      return JSON.stringify(item);
    }).join('\n');
  }
  return JSON.stringify(result);
}

export class HttpMCPClient {
  readonly server: MCPServer;
  tools: MCPToolDefinition[] = [];
  private nextId = 1;
  private sessionId?: string;

  constructor(server: MCPServer) {
    if (!server.url) throw new Error(`MCP server ${server.name} has no URL`);
    this.server = server;
  }

  private async rpc(method: string, params?: unknown, signal?: AbortSignal): Promise<unknown> {
    const id = this.nextId++;
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(this.server.headers ?? {}),
    };
    if (this.sessionId) headers['Mcp-Session-Id'] = this.sessionId;
    const response = await httpText(this.server.url!, {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) }),
      timeoutMs: 30_000,
      signal,
    });
    const session = response.headers['mcp-session-id'];
    if (session) this.sessionId = session;
    if (!response.ok) {
      throw new Error(`MCP ${method} failed (${response.status}): ${response.text.slice(0, 300)}`);
    }
    const data = parseRpcBody(response.text);
    if (data.error) throw new Error(`MCP ${method}: ${data.error.message ?? 'RPC error'}`);
    return data.result;
  }

  private async notify(method: string, signal?: AbortSignal): Promise<void> {
    const headers: Record<string, string> = {
      'Content-Type': 'application/json',
      Accept: 'application/json, text/event-stream',
      ...(this.server.headers ?? {}),
    };
    if (this.sessionId) headers['Mcp-Session-Id'] = this.sessionId;
    const response = await httpText(this.server.url!, {
      method: 'POST',
      headers,
      body: JSON.stringify({ jsonrpc: '2.0', method }),
      timeoutMs: 15_000,
      signal,
    });
    if (!response.ok) throw new Error(`MCP ${method} failed (${response.status})`);
  }

  async initialize(signal?: AbortSignal): Promise<void> {
    await this.rpc('initialize', {
      protocolVersion: '2025-06-18',
      capabilities: {},
      clientInfo: { name: 'DaHooker', version: '1.1.0' },
    }, signal);
    await this.notify('notifications/initialized', signal);
    await this.refreshTools(signal);
  }

  async refreshTools(signal?: AbortSignal): Promise<void> {
    const result = await this.rpc('tools/list', {}, signal) as { tools?: MCPToolDefinition[] };
    this.tools = Array.isArray(result.tools) ? result.tools : [];
  }

  async callTool(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
    const result = await this.rpc('tools/call', { name, arguments: args }, signal) as {
      isError?: boolean;
      content?: unknown;
    };
    const text = resultText(result);
    return result.isError ? `MCP tool error: ${text}` : text;
  }
}

export async function connectHttpMcpServers(
  servers: MCPServer[],
  signal?: AbortSignal,
): Promise<HttpMCPClient[]> {
  const clients: HttpMCPClient[] = [];
  for (const server of servers.filter((item) => item.type === 'http')) {
    const client = new HttpMCPClient(server);
    await client.initialize(signal);
    clients.push(client);
  }
  return clients;
}

export async function testHttpMcpServer(server: MCPServer, signal?: AbortSignal): Promise<number> {
  const client = new HttpMCPClient(server);
  await client.initialize(signal);
  return client.tools.length;
}
