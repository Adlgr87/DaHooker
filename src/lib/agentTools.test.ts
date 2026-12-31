import { afterEach, describe, expect, it, vi } from 'vitest';

import { runAgentChat, type AgentToolContext } from '@/lib/agentTools';
import { buildAgentManifest, type AgentState, type LLMConfig } from '@/lib/agentTypes';

const llm: LLMConfig = {
  provider: 'anthropic',
  baseUrl: 'https://api.anthropic.com',
  apiKey: 'test-key',
  model: 'claude-test',
  systemPrompt: 'Test system prompt',
};

const context: AgentToolContext = {
  execPrivileged: async () => 'unused',
  runTermux: async () => 'unused',
  checkToolchain: async () => 'frida-server: installed',
  installTool: async () => 'unused',
  xposedStatus: async () => 'unused',
  toggleHook: async () => 'unused',
  fridaControl: async () => 'unused',
  analyzeSo: async () => 'unused',
};

function jsonResponse(value: unknown) {
  return new Response(JSON.stringify(value), {
    status: 200,
    headers: { 'Content-Type': 'application/json' },
  });
}

afterEach(() => {
  vi.unstubAllGlobals();
});

describe('runAgentChat', () => {
  it('preserves Anthropic tool_use and tool_result blocks as arrays', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({
        content: [{ type: 'tool_use', id: 'tool-1', name: 'check_toolchain', input: {} }],
      }))
      .mockResolvedValueOnce(jsonResponse({
        content: [{ type: 'text', text: 'The toolchain is ready.' }],
      }));
    vi.stubGlobal('fetch', fetchMock);

    await expect(runAgentChat(llm, [{ role: 'user', content: 'check tools' }], context))
      .resolves.toBe('The toolchain is ready.');

    const secondBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body)) as {
      messages: Array<{ role: string; content: unknown }>;
    };
    expect(secondBody.messages[1].content).toEqual([
      { type: 'tool_use', id: 'tool-1', name: 'check_toolchain', input: {} },
    ]);
    expect(secondBody.messages[2].content).toEqual([
      { type: 'tool_result', tool_use_id: 'tool-1', content: 'frida-server: installed' },
    ]);
  });
});

describe('buildAgentManifest', () => {
  it('redacts API keys, MCP headers, URLs and skill contents', () => {
    const state: AgentState = {
      llm: { ...llm, apiKey: 'llm-super-secret' },
      skills: [{
        id: 'skill-1',
        name: 'Private skill',
        description: 'Private description',
        format: 'text',
        content: 'private-skill-content',
        source: 'manual',
      }],
      mcpServers: [{
        id: 'mcp-1',
        name: 'Private MCP',
        type: 'http',
        url: 'https://user:pass@example.test/mcp?token=url-secret',
        headers: { Authorization: 'Bearer mcp-secret' },
      }],
    };

    const manifest = JSON.stringify(buildAgentManifest(state));
    expect(manifest).not.toContain('llm-super-secret');
    expect(manifest).not.toContain('mcp-secret');
    expect(manifest).not.toContain('url-secret');
    expect(manifest).not.toContain('private-skill-content');
    expect(manifest).toContain('Private skill');
    expect(manifest).toContain('https://example.test/mcp');
  });

  it('redacts URL credentials and query tokens from every exported metadata field', () => {
    const state: AgentState = {
      llm: null,
      skills: [{
        id: 'skill-2',
        name: 'https://user:pass@skills.example.test/private?token=name-secret',
        description: 'Imported from https://user:pass@skills.example.test/private?token=description-secret',
        format: 'text',
        content: 'private-content',
        source: 'url',
      }],
      mcpServers: [{
        id: 'mcp-2',
        name: 'https://user:pass@mcp.example.test/rpc?token=server-name-secret',
        type: 'http',
        url: 'https://user:pass@mcp.example.test/rpc?token=server-url-secret',
      }],
    };

    const manifest = JSON.stringify(buildAgentManifest(state));
    for (const secret of ['user:pass', 'name-secret', 'description-secret', 'server-name-secret', 'server-url-secret']) {
      expect(manifest).not.toContain(secret);
    }
    expect(manifest).toContain('https://skills.example.test/private');
    expect(manifest).toContain('https://mcp.example.test/rpc');
  });
});
