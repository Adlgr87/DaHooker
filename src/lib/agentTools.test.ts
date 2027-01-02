import { afterEach, describe, expect, it, vi } from 'vitest';

import { runAgentChat, type AgentToolContext } from '@/lib/agentTools';
import type { GeneratedFile, ModSpec } from '@/lib/modGenerator';
import { buildAgentManifest, type AgentState, type LLMConfig } from '@/lib/agentTypes';
import { redactManifestText } from '@/lib/urls';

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
  generateMod: async () => 'Module generated.',
  generateFridaHook: async () => 'Frida hook stored.',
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

    const approving: AgentToolContext = { ...context, requestApproval: async () => true };
    await expect(runAgentChat(llm, [{ role: 'user', content: 'check tools' }], approving))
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

  it('fails closed when a privileged tool has no approval handler', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({
        choices: [{
          message: {
            content: null,
            tool_calls: [{
              id: 'call-1',
              type: 'function',
              function: { name: 'exec_privileged', arguments: '{"command":"id"}' },
            }],
          },
        }],
      }))
      .mockResolvedValueOnce(jsonResponse({
        choices: [{ message: { content: 'Approval is required.' } }],
      }));
    vi.stubGlobal('fetch', fetchMock);
    const execPrivileged = vi.fn(async () => 'should not run');

    await expect(runAgentChat(
      { ...llm, provider: 'openai', baseUrl: 'https://api.openai.com/v1' },
      [{ role: 'user', content: 'run id' }],
      { ...context, execPrivileged },
    )).resolves.toBe('Approval is required.');

    expect(execPrivileged).not.toHaveBeenCalled();
    const secondBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body)) as {
      messages: Array<{ role: string; content: string }>;
    };
    expect(secondBody.messages.at(-1)?.content).toContain('requires approval');
  });

  it('requires approval for read-only privileged tools (analyze_so, check_toolchain)', async () => {
    for (const toolName of ['analyze_so', 'check_toolchain'] as const) {
      const fetchMock = vi.fn()
        .mockResolvedValueOnce(jsonResponse({
          choices: [{
            message: {
              content: null,
              tool_calls: [{
                id: 'call-1',
                type: 'function',
                function: { name: toolName, arguments: toolName === 'analyze_so' ? '{"path":"/data/x.so"}' : '{}' },
              }],
            },
          }],
        }))
        .mockResolvedValueOnce(jsonResponse({
          choices: [{ message: { content: 'Blocked.' } }],
        }));
      vi.stubGlobal('fetch', fetchMock);

      const analyzeSo = vi.fn(async () => 'should not run');
      const checkToolchain = vi.fn(async () => 'should not run');
      await expect(runAgentChat(
        { ...llm, provider: 'openai', baseUrl: 'https://api.openai.com/v1' },
        [{ role: 'user', content: toolName }],
        { ...context, analyzeSo, checkToolchain },
      )).resolves.toBe('Blocked.');

      expect(analyzeSo).not.toHaveBeenCalled();
      expect(checkToolchain).not.toHaveBeenCalled();
      const secondBody = JSON.parse(String(fetchMock.mock.calls[1][1]?.body)) as {
        messages: Array<{ role: string; content: string }>;
      };
      expect(secondBody.messages.at(-1)?.content).toContain('requires approval');
    }
  });

  it('requires approval before generating a module or a Frida hook', async () => {
    const cases = [
      {
        name: 'generate_xposed_module',
        arguments: JSON.stringify({
          name: 'login-bypass',
          package_id: 'com.example.myhooks',
          api: 'legacy',
          summary: 'test',
          hooks_json: '[{"className":"com.example.Login","methodName":"check"}]',
        }),
        spy: 'generateMod',
      },
      {
        name: 'generate_frida_hook',
        arguments: JSON.stringify({ target: 'com.example.app', script: 'Java.perform(() => {});' }),
        spy: 'generateFridaHook',
      },
    ] as const;

    for (const item of cases) {
      const fetchMock = vi.fn()
        .mockResolvedValueOnce(jsonResponse({
          choices: [{
            message: {
              content: null,
              tool_calls: [{ id: 'call-1', type: 'function', function: { name: item.name, arguments: item.arguments } }],
            },
          }],
        }))
        .mockResolvedValueOnce(jsonResponse({
          choices: [{ message: { content: 'Blocked.' } }],
        }));
      vi.stubGlobal('fetch', fetchMock);

      const generateMod = vi.fn(async () => 'should not run');
      const generateFridaHook = vi.fn(async () => 'should not run');
      await expect(runAgentChat(
        { ...llm, provider: 'openai', baseUrl: 'https://api.openai.com/v1' },
        [{ role: 'user', content: item.name }],
        { ...context, generateMod, generateFridaHook },
      )).resolves.toBe('Blocked.');

      expect(generateMod).not.toHaveBeenCalled();
      expect(generateFridaHook).not.toHaveBeenCalled();
    }
  });

  it('generates a module after approval and stores the project files', async () => {
    const fetchMock = vi.fn()
      .mockResolvedValueOnce(jsonResponse({
        content: [{
          type: 'tool_use',
          id: 'tool-1',
          name: 'generate_xposed_module',
          input: {
            name: 'login-bypass',
            package_id: 'com.example.myhooks',
            api: 'api102',
            target_package: 'com.target.app',
            summary: 'Log the login result.',
            hooks_json: '[{"className":"com.example.Login","methodName":"check","action":"after"}]',
          },
        }],
      }))
      .mockResolvedValueOnce(jsonResponse({
        content: [{ type: 'text', text: 'Done.' }],
      }));
    vi.stubGlobal('fetch', fetchMock);

    const generateMod = vi.fn(async (spec: ModSpec, files: GeneratedFile[]) => `generated ${files.length} files`);
    const approving: AgentToolContext = {
      ...context,
      requestApproval: async () => true,
      generateMod,
    };
    await expect(
      runAgentChat(llm, [{ role: 'user', content: 'generate a module' }], approving),
    ).resolves.toBe('Done.');

    expect(generateMod).toHaveBeenCalledTimes(1);
    const [spec, files] = generateMod.mock.calls[0];
    expect(spec.packageId).toBe('com.example.myhooks');
    expect(spec.api).toBe('api102');
    expect(files.map((file) => file.path)).toContain(
      'app/src/main/resources/META-INF/xposed/java_init.list',
    );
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
      mods: [],
      fridaScripts: [],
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
    expect(manifest).toContain('https://example.test');
    expect(manifest).not.toContain('/mcp');
    expect(manifest).not.toContain('user:pass');
  });
});

describe('redactManifestText', () => {
  it('redacts URI schemes that do not use //', () => {
    expect(redactManifestText('data:text/plain,secret')).not.toContain('secret');
    expect(redactManifestText('https:example.com?token=secret')).not.toContain('token');
    expect(redactManifestText('ssh:user:pass@example.test')).not.toContain('user:pass');
    expect(redactManifestText('https://example.test/path with?token=secret')).not.toContain('secret');
    expect(redactManifestText('https://example.test/path with?token=secret')).not.toContain('with?token');
    expect(redactManifestText("https://example.test?token='secret'")).not.toContain('secret');
    expect(redactManifestText('https://example.test/path|token=secret')).not.toContain('secret');
    expect(redactManifestText('See https://example.test/path for details.')).toBe('See https://example.test for details.');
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
      mods: [],
      fridaScripts: [],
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
    expect(manifest).toContain('https://skills.example.test');
    expect(manifest).toContain('https://mcp.example.test');
  });
});
