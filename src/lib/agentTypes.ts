/**
 * Agent-facing types and parsing helpers for JsxposedX Web.
 *
 * - Skills: agent skills stored as text in the most common formats
 *   (plain text, markdown, YAML, JSON) or imported from JSON/URL.
 * - MCP: Model Context Protocol client configuration. This build executes
 *   Streamable HTTP servers; stdio/SSE definitions can be stored for export.
 *   The public manifest is redacted and does not expose an MCP server.
 * - LLM: bring-your-own-key (BYOK) configuration for any provider.
 */

export type SkillFormat = 'text' | 'markdown' | 'yaml' | 'json';
export type AgentSkillSource = 'manual' | 'json' | 'url';

export interface AgentSkill {
  id: string;
  name: string;
  description: string;
  format: SkillFormat;
  content: string;
  source: AgentSkillSource;
}

export type MCPType = 'stdio' | 'http' | 'sse';

export interface MCPServer {
  id: string;
  name: string;
  type: MCPType;
  command?: string;
  args?: string[];
  url?: string;
  headers?: Record<string, string>;
}

export type LLMProvider = 'openai' | 'anthropic' | 'huggingface' | 'local' | 'custom';

export interface LLMConfig {
  provider: LLMProvider;
  baseUrl: string;
  apiKey: string;
  model: string;
  systemPrompt: string;
}

export interface AgentState {
  llm: LLMConfig | null;
  skills: AgentSkill[];
  mcpServers: MCPServer[];
}

export const SKILL_FORMATS: SkillFormat[] = ['text', 'markdown', 'yaml', 'json'];

export const MCP_TYPES: MCPType[] = ['stdio', 'http', 'sse'];

let counter = 0;

export function createAgentId(prefix: string): string {
  counter += 1;
  return `${prefix}-${Date.now().toString(36)}-${counter}`;
}

export function detectSkillFormat(content: string): SkillFormat {
  const trimmed = content.trim();
  if (!trimmed) return 'text';
  if (trimmed.startsWith('{') || trimmed.startsWith('[')) return 'json';
  if (trimmed.startsWith('#')) return 'markdown';
  if (/^[a-zA-Z_][\w-]*:(\s|$)/m.test(trimmed)) return 'yaml';
  return 'text';
}

function asString(value: unknown): string | undefined {
  return typeof value === 'string' ? value : undefined;
}

/**
 * Parse a JSON document into one or more skills. Accepts either a single
 * skill object or an array of skill objects. Each entry must have `name`
 * and `content`; `description` and `format` are optional.
 */
export function parseSkillJson(raw: string): AgentSkill[] {
  const data: unknown = JSON.parse(raw);
  const list: unknown[] = Array.isArray(data) ? data : [data];

  return list.map((entry) => {
    if (typeof entry !== 'object' || entry === null) {
      throw new Error('Each skill entry must be a JSON object');
    }
    const record = entry as Record<string, unknown>;
    const name = asString(record.name);
    const content = asString(record.content);

    if (!name || !name.trim()) {
      throw new Error('Skill "name" is required');
    }
    if (content === undefined) {
      throw new Error(`Skill "${name}" is missing "content"`);
    }

    const rawFormat = asString(record.format) as SkillFormat | undefined;
    const format: SkillFormat =
      rawFormat && SKILL_FORMATS.includes(rawFormat) ? rawFormat : 'text';

    return {
      id: createAgentId('skill'),
      name: name.trim(),
      description: asString(record.description) ?? '',
      format,
      content,
      source: 'json',
    };
  });
}

/**
 * Parse a JSON document into one or more MCP server definitions. Accepts
 * either a single server object or an array. Supports stdio (command + args)
 * and remote (http/sse + url) servers.
 */
export function parseMcpJson(raw: string): MCPServer[] {
  const data: unknown = JSON.parse(raw);
  const list: unknown[] = Array.isArray(data) ? data : [data];

  return list.map((entry) => {
    if (typeof entry !== 'object' || entry === null) {
      throw new Error('Each MCP server entry must be a JSON object');
    }
    const record = entry as Record<string, unknown>;
    const name = asString(record.name);
    const type = asString(record.type) as MCPType | undefined;

    if (!name || !name.trim()) {
      throw new Error('MCP server "name" is required');
    }
    if (!type || !MCP_TYPES.includes(type)) {
      throw new Error(
        `MCP server "${name}" has an unsupported type. Use one of: ${MCP_TYPES.join(', ')}`,
      );
    }

    if (type === 'stdio') {
      const command = asString(record.command);
      if (!command) {
        throw new Error(`MCP server "${name}" (stdio) requires a "command"`);
      }
      const args = Array.isArray(record.args)
        ? record.args.map((arg) => String(arg))
        : [];
      return {
        id: createAgentId('mcp'),
        name: name.trim(),
        type,
        command,
        args,
      };
    }

    const url = asString(record.url);
    if (!url) {
      throw new Error(`MCP server "${name}" (${type}) requires a "url"`);
    }
    const headers: Record<string, string> = {};
    if (typeof record.headers === 'object' && record.headers !== null) {
      for (const [key, value] of Object.entries(record.headers)) {
        headers[key] = String(value);
      }
    }
    return {
      id: createAgentId('mcp'),
      name: name.trim(),
      type,
      url,
      headers: Object.keys(headers).length > 0 ? headers : undefined,
    };
  });
}

export function skillToMarkdown(skill: AgentSkill): string {
  const frontmatter = [
    '---',
    `name: ${skill.name}`,
    `description: ${skill.description || ''}`,
    `format: ${skill.format}`,
    '---',
    '',
  ].join('\n');
  return `${frontmatter}${skill.content}\n`;
}

/** Build a public, secret-free agent manifest. */
function publicServerUrl(value?: string): string | null {
  if (!value) return null;
  try {
    const url = new URL(value);
    url.username = '';
    url.password = '';
    url.search = '';
    url.hash = '';
    return url.toString();
  } catch {
    return null;
  }
}

export function redactManifestText(value: string): string {
  return value.replace(/https?:\/\/[^\s<>"']+/gi, (match) => {
    const trailing = match.match(/[),.;!?]+$/)?.[0] ?? '';
    const raw = trailing ? match.slice(0, -trailing.length) : match;
    return `${publicServerUrl(raw) ?? '[redacted-url]'}${trailing}`;
  });
}

export function buildAgentManifest(state: AgentState): Record<string, unknown> {
  return {
    name: 'DaHooker',
    type: 'agent',
    description:
      'Android toolkit for Xposed/LSPosed hook labs, Frida, root/Shizuku execution and AI-assisted reverse engineering. Bring your own LLM, add agent skills, and connect via MCP.',
    version: '1.1.0',
    url: typeof window !== 'undefined' ? window.location.origin : '',
    endpoints: {
      home: '/',
      projects: '/projects',
      settings: '/settings',
      skills: '/settings?tab=skills',
      mcp: '/settings?tab=mcp',
      llm: '/settings?tab=llm',
    },
    capabilities: {
      llm: {
        byok: true,
        providers: ['openai', 'anthropic', 'huggingface', 'local', 'custom'],
        configured: state.llm !== null,
        model: state.llm?.model ?? null,
      },
      skills: {
        formats: SKILL_FORMATS,
        import: ['json', 'url'],
        count: state.skills.length,
        list: state.skills.map((skill) => ({
          name: redactManifestText(skill.name),
          description: redactManifestText(skill.description),
          format: skill.format,
          source: redactManifestText(skill.source),
        })),
      },
      mcp: {
        modes: ['http'],
        count: state.mcpServers.length,
        servers: state.mcpServers.map((server) => ({
          name: redactManifestText(server.name),
          type: server.type,
          url: publicServerUrl(server.url),
        })),
      },
    },
  };
}

export function downloadJson(filename: string, data: unknown): void {
  const blob = new Blob([JSON.stringify(data, null, 2)], {
    type: 'application/json',
  });
  const url = URL.createObjectURL(blob);
  const anchor = document.createElement('a');
  anchor.href = url;
  anchor.download = filename;
  document.body.appendChild(anchor);
  anchor.click();
  document.body.removeChild(anchor);
  URL.revokeObjectURL(url);
}
