import type { LLMConfig } from '@/lib/agentTypes';

/**
 * Agentic tool-calling for JsxposedX Web.
 *
 * The LLM can invoke real on-device tools: privileged shell execution, Termux
 * commands, toolchain verification/installation, Xposed hook toggles and
 * Frida server control. The loop is implemented for OpenAI-compatible
 * endpoints and Anthropic.
 */

export interface ChatMessage {
  role: 'user' | 'assistant' | 'system';
  content: string;
}

export interface AgentToolContext {
  execPrivileged: (command: string) => Promise<string>;
  runTermux: (command: string) => Promise<string>;
  checkToolchain: () => Promise<string>;
  installTool: (id: string) => Promise<string>;
  xposedStatus: () => Promise<string>;
  toggleHook: (hook: string) => Promise<string>;
  fridaControl: (action: 'start' | 'stop' | 'status') => Promise<string>;
  analyzeSo: (path: string) => Promise<string>;
}

export const HOOK_KEYS = [
  'hideRoot',
  'hideXposed',
  'removeScreenshotDetection',
  'removeCaptureDetection',
  'removeDialogs',
  'modifiedVersion',
  'injectTip',
  'algorithmicTracking',
] as const;

type JsonSchema = {
  type: 'object';
  properties: Record<string, { type: string; description?: string; enum?: string[] }>;
  required?: string[];
};

interface AgentTool {
  type: 'function';
  function: {
    name: string;
    description: string;
    parameters: JsonSchema;
  };
}

const TOOL_DEFINITIONS: AgentTool[] = [
  {
    type: 'function',
    function: {
      name: 'exec_privileged',
      description:
        'Run a shell command on the Android device with root or Shizuku privileges. Use for system inspection, package management and tooling.',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'Full shell command (pipes allowed)' },
        },
        required: ['command'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'run_termux',
      description: 'Run a command inside the Termux environment (Linux tools: apktool, jadx, aapt, git, python).',
      parameters: {
        type: 'object',
        properties: {
          command: { type: 'string', description: 'Command to run in Termux' },
        },
        required: ['command'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'check_toolchain',
      description:
        'Verify which reverse-engineering tools are installed on the device (frida-server, apktool, jadx, aapt, zipalign, apksigner, adb, lspctl, busybox).',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'install_tool',
      description: 'Install a missing tool. Use the tool id from check_toolchain.',
      parameters: {
        type: 'object',
        properties: {
          tool_id: {
            type: 'string',
            description: 'Tool id',
            enum: [
              'frida-server',
              'frida-ps',
              'adb',
              'magisk',
              'lspctl',
              'busybox',
              'termux',
              'apktool',
              'jadx',
              'android-tools',
              'git',
              'python',
              'binutils',
            ],
          },
        },
        required: ['tool_id'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'xposed_status',
      description:
        'Report whether LSPosed/Vector is installed, whether this app is scoped and which hooks are applied.',
      parameters: { type: 'object', properties: {} },
    },
  },
  {
    type: 'function',
    function: {
      name: 'toggle_hook',
      description: 'Enable or disable one of the Xposed quick hooks.',
      parameters: {
        type: 'object',
        properties: {
          hook: { type: 'string', description: 'Hook key', enum: [...HOOK_KEYS] },
        },
        required: ['hook'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'frida_control',
      description: 'Start, stop or check the on-device Frida server.',
      parameters: {
        type: 'object',
        properties: {
          action: { type: 'string', description: 'Action', enum: ['start', 'stop', 'status'] },
        },
        required: ['action'],
      },
    },
  },
  {
    type: 'function',
    function: {
      name: 'analyze_so',
      description:
        'Analyze an ELF/.so library on the device (ELF header, sections, exports, imports, JNI symbols, strings). Requires root or Termux binutils.',
      parameters: {
        type: 'object',
        properties: {
          path: { type: 'string', description: 'Absolute path to the .so file' },
        },
        required: ['path'],
      },
    },
  },
];

type ToolName =
  | 'exec_privileged'
  | 'run_termux'
  | 'check_toolchain'
  | 'install_tool'
  | 'xposed_status'
  | 'toggle_hook'
  | 'frida_control'
  | 'analyze_so';

async function executeTool(
  name: ToolName,
  args: Record<string, unknown>,
  context: AgentToolContext,
): Promise<string> {
  switch (name) {
    case 'exec_privileged':
      return context.execPrivileged(String(args.command ?? ''));
    case 'run_termux':
      return context.runTermux(String(args.command ?? ''));
    case 'check_toolchain':
      return context.checkToolchain();
    case 'install_tool':
      return context.installTool(String(args.tool_id ?? ''));
    case 'xposed_status':
      return context.xposedStatus();
    case 'toggle_hook':
      return context.toggleHook(String(args.hook ?? ''));
    case 'frida_control':
      return context.fridaControl(
        (args.action as 'start' | 'stop' | 'status') ?? 'status',
      );
    case 'analyze_so':
      return context.analyzeSo(String(args.path ?? ''));
    default:
      return `Unknown tool: ${String(name)}`;
  }
}

function normalizeBaseUrl(baseUrl: string, provider: LLMConfig['provider']): string {
  const trimmed = baseUrl.replace(/\/+$/, '');
  if (provider === 'anthropic') {
    return trimmed || 'https://api.anthropic.com';
  }
  return trimmed || 'https://api.openai.com/v1';
}

interface OpenAIToolCall {
  id: string;
  function: { name: string; arguments: string };
}

/**
 * Run an agentic chat turn with tool calling. Returns the final assistant
 * message text. Throws on transport errors.
 */
export async function runAgentChat(
  llm: LLMConfig,
  messages: ChatMessage[],
  context: AgentToolContext,
  maxRounds = 6,
): Promise<string> {
  const system = llm.systemPrompt?.trim();
  const base = normalizeBaseUrl(llm.baseUrl, llm.provider);

  if (llm.provider === 'anthropic') {
    return runAnthropicChat(base, llm, messages, system, context, maxRounds);
  }
  return runOpenAIChat(base, llm, messages, system, context, maxRounds);
}

async function runOpenAIChat(
  base: string,
  llm: LLMConfig,
  messages: ChatMessage[],
  system: string | undefined,
  context: AgentToolContext,
  maxRounds: number,
): Promise<string> {
  const history: Array<Record<string, unknown>> = [
    ...(system ? [{ role: 'system', content: system }] : []),
    ...messages.map((message) => ({ role: message.role, content: message.content })),
  ];

  for (let round = 0; round < maxRounds; round += 1) {
    const response = await fetch(`${base}/chat/completions`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        ...(llm.apiKey ? { Authorization: `Bearer ${llm.apiKey}` } : {}),
      },
      body: JSON.stringify({
        model: llm.model,
        messages: history,
        tools: TOOL_DEFINITIONS,
        tool_choice: 'auto',
      }),
    });

    if (!response.ok) {
      throw new Error(`LLM error ${response.status}: ${await response.text()}`);
    }

    const data = (await response.json()) as {
      choices?: Array<{
        message?: {
          content?: string | null;
          tool_calls?: OpenAIToolCall[];
        };
      }>;
    };

    const message = data.choices?.[0]?.message;
    const toolCalls = message?.tool_calls ?? [];

    if (toolCalls.length === 0) {
      return message?.content ?? '';
    }

    history.push({
      role: 'assistant',
      content: message?.content ?? null,
      tool_calls: toolCalls,
    });

    for (const call of toolCalls) {
      const name = call.function.name as ToolName;
      let args: Record<string, unknown> = {};
      try {
        args = JSON.parse(call.function.arguments || '{}') as Record<string, unknown>;
      } catch {
        args = {};
      }
      const output = await executeTool(name, args, context);
      history.push({
        role: 'tool',
        tool_call_id: call.id,
        content: output,
      });
    }
  }

  return 'The agent reached its tool-call limit without a final answer.';
}

async function runAnthropicChat(
  base: string,
  llm: LLMConfig,
  messages: ChatMessage[],
  system: string | undefined,
  context: AgentToolContext,
  maxRounds: number,
): Promise<string> {
  let conversation = messages.map((message) => ({
    role: message.role,
    content: message.content,
  }));

  const tools = TOOL_DEFINITIONS.map((tool) => ({
    name: tool.function.name,
    description: tool.function.description,
    input_schema: tool.function.parameters,
  }));

  for (let round = 0; round < maxRounds; round += 1) {
    const response = await fetch(`${base}/v1/messages`, {
      method: 'POST',
      headers: {
        'Content-Type': 'application/json',
        'x-api-key': llm.apiKey,
        'anthropic-version': '2023-06-01',
      },
      body: JSON.stringify({
        model: llm.model,
        max_tokens: 2048,
        ...(system ? { system } : {}),
        tools,
        messages: conversation,
      }),
    });

    if (!response.ok) {
      throw new Error(`Anthropic error ${response.status}: ${await response.text()}`);
    }

    const data = (await response.json()) as {
      content?: Array<
        | { type: 'text'; text?: string }
        | { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> }
      >;
    };

    const blocks = data.content ?? [];
    const toolUses = blocks.filter(
      (block): block is { type: 'tool_use'; id: string; name: string; input: Record<string, unknown> } =>
        block.type === 'tool_use',
    );

    if (toolUses.length === 0) {
      return blocks
        .filter((block) => block.type === 'text')
        .map((block) => (block as { text?: string }).text ?? '')
        .join('');
    }

    conversation = [
      ...conversation,
      { role: 'assistant', content: JSON.stringify(blocks) },
    ];

    const results = toolUses.map((use) => {
      const output = executeTool(use.name as ToolName, use.input ?? {}, context);
      return { id: use.id, output };
    });

    conversation = [
      ...conversation,
      {
        role: 'user',
        content: JSON.stringify(
          await Promise.all(
            results.map(async (item) => ({
              type: 'tool_result',
              tool_use_id: item.id,
              content: await item.output,
            })),
          ),
        ),
      },
    ];
  }

  return 'The agent reached its tool-call limit without a final answer.';
}
