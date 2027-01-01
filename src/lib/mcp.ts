import type { MCPServer } from '@/lib/agentTypes';
import { httpText } from '@/lib/http';
import { parseHttpUrl } from '@/lib/urls';

export const MCP_PROTOCOL_VERSION = '2025-06-18';

export interface MCPToolDefinition {
  name: string;
  description?: string;
  inputSchema: Record<string, unknown>;
}

interface RPCResponse {
  jsonrpc?: string;
  id?: string | number | null;
  result?: unknown;
  error?: { code?: number; message?: string };
}

function isRecord(value: unknown): value is Record<string, unknown> {
  return typeof value === 'object' && value !== null && !Array.isArray(value);
}

const MAX_MCP_TOOLS = 200;
const MAX_MCP_DESCRIPTION_CHARS = 2_000;
const MAX_MCP_SCHEMA_CHARS = 16_384;
const MAX_MCP_TOOL_PAYLOAD_CHARS = 128_000;

function normalizeTool(value: unknown): MCPToolDefinition | null {
  if (!isRecord(value) || typeof value.name !== 'string' || !value.name.trim()) return null;
  const rawSchema = isRecord(value.inputSchema) ? value.inputSchema : { type: 'object' };
  const inputSchema = JSON.stringify(rawSchema).length <= MAX_MCP_SCHEMA_CHARS
    ? rawSchema
    : { type: 'object', properties: {} };
  const description = typeof value.description === 'string'
    ? value.description.slice(0, MAX_MCP_DESCRIPTION_CHARS)
    : undefined;
  return { name: value.name, description, inputSchema };
}

function selectResponse(value: unknown, expectedId: number): RPCResponse {
  if (Array.isArray(value)) {
    for (const item of value) {
      if (isRecord(item) && item.id === expectedId) return item as RPCResponse;
    }
    throw new Error('MCP server returned no response for this request');
  }
  if (!isRecord(value)) throw new Error('MCP server returned an unreadable response');
  if (value.id !== expectedId) {
    throw new Error('MCP server returned a response for a different request');
  }
  return value as RPCResponse;
}

function parseRpcBody(body: string, expectedId: number): RPCResponse {
  const trimmed = body.trim().replace(/^\uFEFF/, '');
  if (!trimmed) throw new Error('MCP server returned an empty response');
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) {
    return selectResponse(JSON.parse(trimmed) as unknown, expectedId);
  }

  const events = trimmed.split(/\r?\n\r?\n/);
  for (const event of events) {
    const payload = event
      .split(/\r?\n/)
      .filter((line) => line.startsWith('data:'))
      .map((line) => line.slice(5).trimStart())
      .join('\n')
      .trim();
    if (!payload) continue;
    try {
      const value = JSON.parse(payload) as unknown;
      if (Array.isArray(value)) {
        const match = value.find((item) => isRecord(item) && item.id === expectedId);
        if (isRecord(match)) return match as RPCResponse;
        continue;
      }
      if (isRecord(value) && value.id === expectedId) return value as RPCResponse;
    } catch (error) {
      if (!(error instanceof SyntaxError)) throw error;
    }
  }
  throw new Error('MCP server returned no response for this request');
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

function headerValue(headers: Record<string, string>, name: string): string | undefined {
  const lowerName = name.toLowerCase();
  const entry = Object.entries(headers).find(([key]) => key.toLowerCase() === lowerName);
  return entry?.[1];
}

export class HttpMCPClient {
  readonly server: MCPServer;
  tools: MCPToolDefinition[] = [];
  private nextId = 1;
  private sessionId?: string;
  private protocolVersion?: string;
  private reinitializing = false;

  constructor(server: MCPServer) {
    if (!server.url) throw new Error(`MCP server ${server.name} has no URL`);
    parseHttpUrl(server.url, `MCP server ${server.name} URL`);
    this.server = server;
  }

  private headers(includeSession = true): Record<string, string> {
    const headers: Record<string, string> = { ...(this.server.headers ?? {}) };
    for (const key of Object.keys(headers)) {
      const lower = key.toLowerCase();
      if (['content-type', 'accept', 'mcp-session-id', 'mcp-protocol-version'].includes(lower)) {
        delete headers[key];
      }
    }
    headers['Content-Type'] = 'application/json';
    headers.Accept = 'application/json, text/event-stream';
    if (includeSession && this.sessionId) headers['Mcp-Session-Id'] = this.sessionId;
    if (this.protocolVersion) headers['MCP-Protocol-Version'] = this.protocolVersion;
    return headers;
  }

  private async rpc(
    method: string,
    params?: unknown,
    signal?: AbortSignal,
    allowReinitialize = true,
  ): Promise<unknown> {
    const id = this.nextId++;
    const response = await httpText(this.server.url!, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ jsonrpc: '2.0', id, method, ...(params === undefined ? {} : { params }) }),
      timeoutMs: 30_000,
      signal,
    });
    const session = headerValue(response.headers, 'mcp-session-id');
    if (session) this.sessionId = session;

    if (response.status === 404 && this.sessionId && method !== 'initialize' && allowReinitialize && !this.reinitializing) {
      this.sessionId = undefined;
      this.protocolVersion = undefined;
      this.reinitializing = true;
      try {
        await this.initialize(signal);
      } finally {
        this.reinitializing = false;
      }
      return this.rpc(method, params, signal, false);
    }

    if (!response.ok) {
      throw new Error(`MCP ${method} failed (${response.status}): ${response.text.slice(0, 300)}`);
    }
    const data = parseRpcBody(response.text, id);
    if (data.error) throw new Error(`MCP ${method}: ${data.error.message ?? 'RPC error'}`);
    return data.result;
  }

  private async notify(method: string, signal?: AbortSignal): Promise<void> {
    const response = await httpText(this.server.url!, {
      method: 'POST',
      headers: this.headers(),
      body: JSON.stringify({ jsonrpc: '2.0', method }),
      timeoutMs: 15_000,
      signal,
    });
    const session = headerValue(response.headers, 'mcp-session-id');
    if (session) this.sessionId = session;
    if (!response.ok) throw new Error(`MCP ${method} failed (${response.status})`);
  }

  async initialize(signal?: AbortSignal): Promise<void> {
    const result = await this.rpc('initialize', {
      protocolVersion: MCP_PROTOCOL_VERSION,
      capabilities: {},
      clientInfo: { name: 'DaHooker', version: '1.1.0' },
    }, signal);
    if (isRecord(result) && typeof result.protocolVersion === 'string') {
      this.protocolVersion = result.protocolVersion;
    } else {
      this.protocolVersion = MCP_PROTOCOL_VERSION;
    }
    await this.notify('notifications/initialized', signal);
    await this.refreshTools(signal);
  }

  async refreshTools(signal?: AbortSignal): Promise<void> {
    const tools: MCPToolDefinition[] = [];
    const cursors = new Set<string>();
    let toolPayloadChars = 0;
    let cursor: string | undefined;
    do {
      const result = await this.rpc('tools/list', cursor ? { cursor } : {}, signal) as {
        tools?: MCPToolDefinition[];
        nextCursor?: unknown;
      };
      if (Array.isArray(result.tools)) {
        for (const value of result.tools) {
          const tool = normalizeTool(value);
          if (!tool) continue;
          if (tools.length >= MAX_MCP_TOOLS) throw new Error(`MCP server exceeded ${MAX_MCP_TOOLS} tools`);
          toolPayloadChars += JSON.stringify(tool).length;
          if (toolPayloadChars > MAX_MCP_TOOL_PAYLOAD_CHARS) {
            throw new Error(`MCP tool definitions exceeded ${MAX_MCP_TOOL_PAYLOAD_CHARS} characters`);
          }
          tools.push(tool);
        }
      }
      cursor = typeof result.nextCursor === 'string' && result.nextCursor ? result.nextCursor : undefined;
      if (cursor) {
        if (cursors.has(cursor)) throw new Error('MCP server repeated a tools/list cursor');
        cursors.add(cursor);
        if (cursors.size > 100) throw new Error('MCP tools/list pagination exceeded 100 pages');
      }
    } while (cursor);
    this.tools = tools;
  }

  async callTool(name: string, args: Record<string, unknown>, signal?: AbortSignal): Promise<string> {
    const result = await this.rpc('tools/call', { name, arguments: args }, signal) as {
      isError?: boolean;
      content?: unknown;
    };
    const text = resultText(result);
    return result.isError ? `MCP tool error: ${text}` : text;
  }

  async close(signal?: AbortSignal): Promise<void> {
    const headers = this.headers();
    this.sessionId = undefined;
    this.protocolVersion = undefined;
    this.tools = [];
    if (!headers['Mcp-Session-Id']) return;
    try {
      await httpText(this.server.url!, {
        method: 'DELETE',
        headers,
        timeoutMs: 10_000,
        signal: signal?.aborted ? undefined : signal,
      });
    } catch {
      // Session cleanup is best-effort; an expired session is already gone.
    }
  }
}

export async function connectHttpMcpServers(
  servers: MCPServer[],
  signal?: AbortSignal,
): Promise<HttpMCPClient[]> {
  const clients: HttpMCPClient[] = [];
  try {
    for (const server of servers.filter((item) => item.type === 'http')) {
      const client = new HttpMCPClient(server);
      try {
        await client.initialize(signal);
        clients.push(client);
      } catch (error) {
        await client.close();
        throw error;
      }
    }
    return clients;
  } catch (error) {
    await Promise.allSettled(clients.map((client) => client.close()));
    throw error;
  }
}

export async function testHttpMcpServer(server: MCPServer, signal?: AbortSignal): Promise<number> {
  const client = new HttpMCPClient(server);
  try {
    await client.initialize(signal);
    return client.tools.length;
  } finally {
    await client.close();
  }
}
