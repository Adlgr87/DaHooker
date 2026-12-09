import { useSearchParams } from 'react-router-dom';
import { useState } from 'react';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Bot, FileJson, Terminal, Wrench, Zap } from 'lucide-react';

import { useAgentState } from '@/components/AgentProvider';
import type { LLMConfig } from '@/lib/agentTypes';

const TABS = [
  { value: 'quick', label: 'Quick Functions' },
  { value: 'ai', label: 'AI Reverse' },
  { value: 'xposed', label: 'Xposed Project' },
  { value: 'frida', label: 'Frida Project' },
  { value: 'repository', label: 'Repository' },
] as const;

const quickFunctions: Array<{ key: string; description: string }> = [
  { key: 'injectTip', description: 'Show an injection tip overlay when a target app starts.' },
  { key: 'removeScreenshotDetection', description: 'Disable screenshot/capture detection in the target.' },
  { key: 'removeDialogs', description: 'Auto-dismiss system dialogs triggered by the target app.' },
  { key: 'removeCaptureDetection', description: 'Bypass screen-capture and record detection.' },
  { key: 'modifiedVersion', description: 'Spoof the reported app version to the target.' },
  { key: 'hideXposed', description: 'Hide Xposed/LSPosed traces from the target app.' },
  { key: 'hideRoot', description: 'Hide root indicators (su, Magisk, busybox) from the target.' },
  { key: 'hideApps', description: 'Hide selected apps from the target app package list.' },
  { key: 'algorithmicTracking', description: 'Neutralize algorithmic tracking and telemetry calls.' },
];

interface ChatMessage {
  role: 'user' | 'assistant';
  content: string;
}

function normalizeBaseUrl(baseUrl: string): string {
  return baseUrl.replace(/\/+$/, '');
}

async function askLLM(llm: LLMConfig, messages: ChatMessage[]): Promise<string> {
  const system = llm.systemPrompt?.trim();

  if (llm.provider === 'anthropic') {
    const base = normalizeBaseUrl(llm.baseUrl || 'https://api.anthropic.com');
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
        messages: messages.map((message) => ({
          role: message.role,
          content: message.content,
        })),
      }),
    });
    if (!response.ok) {
      throw new Error(`Anthropic error ${response.status}: ${await response.text()}`);
    }
    const data = (await response.json()) as {
      content?: Array<{ type: string; text?: string }>;
    };
    return data.content?.map((block) => block.text ?? '').join('') ?? '';
  }

  // OpenAI-compatible (also the default for the "custom" provider).
  const base = normalizeBaseUrl(llm.baseUrl || 'https://api.openai.com/v1');
  const payload: Record<string, unknown> = {
    model: llm.model,
    messages: [
      ...(system ? [{ role: 'system', content: system }] : []),
      ...messages.map((message) => ({ role: message.role, content: message.content })),
    ],
  };
  const response = await fetch(`${base}/chat/completions`, {
    method: 'POST',
    headers: {
      'Content-Type': 'application/json',
      ...(llm.apiKey ? { Authorization: `Bearer ${llm.apiKey}` } : {}),
    },
    body: JSON.stringify(payload),
  });
  if (!response.ok) {
    throw new Error(`LLM error ${response.status}: ${await response.text()}`);
  }
  const data = (await response.json()) as {
    choices?: Array<{ message?: { content?: string } }>;
  };
  return data.choices?.[0]?.message?.content ?? '';
}

function QuickFunctions() {
  return (
    <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
      {quickFunctions.map((fn) => (
        <Card key={fn.key} className="gap-2">
          <CardHeader className="gap-1.5">
            <div className="flex items-center justify-between gap-2">
              <CardTitle className="font-mono text-sm">{fn.key}</CardTitle>
              <Badge variant="outline">hook</Badge>
            </div>
            <CardDescription className="text-xs">{fn.description}</CardDescription>
          </CardHeader>
        </Card>
      ))}
      <Alert className="sm:col-span-2">
        <AlertTitle>Web build</AlertTitle>
        <AlertDescription>
          These quick functions run on the Android/Xposed side. In this web build they are
          listed for reference — connect the companion module or use the Frida runtime to
          apply them on a device.
        </AlertDescription>
      </Alert>
    </div>
  );
}

function AiReverse() {
  const { state } = useAgentState();
  const llm = state.llm;
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const send = async () => {
    const text = input.trim();
    if (!text || isLoading) return;

    setError(null);
    const nextMessages: ChatMessage[] = [...messages, { role: 'user', content: text }];
    setMessages(nextMessages);
    setInput('');
    setIsLoading(true);

    try {
      if (!llm) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content:
              'No LLM is configured yet. Open Settings → LLM and add your provider, API key and model — the app is fully BYOK, so your key stays in your browser.',
          },
        ]);
        return;
      }
      const reply = await askLLM(llm, nextMessages);
      setMessages((prev) => [...prev, { role: 'assistant', content: reply }]);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsLoading(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-medium">AI Reverse chat</h3>
          <p className="text-sm text-muted-foreground">
            Ask about APK context, SO exports, JNI signatures and hook strategies.
          </p>
        </div>
        <Badge variant={llm ? 'default' : 'secondary'}>
          {llm ? `${llm.provider} · ${llm.model}` : 'LLM not configured'}
        </Badge>
      </div>

      <Card className="gap-0">
        <div className="flex min-h-72 flex-col gap-3 p-4">
          {messages.length === 0 && !isLoading ? (
            <div className="flex flex-1 flex-col items-center justify-center gap-2 text-center text-sm text-muted-foreground">
              <Bot className="size-8" />
              <p>
                Start a conversation. Your LLM never leaves the provider you configured in
                Settings → LLM.
              </p>
            </div>
          ) : (
            messages.map((message, index) => (
              <div
                key={index}
                className={`rounded-lg px-3 py-2 text-sm ${
                  message.role === 'user'
                    ? 'ml-auto bg-primary text-primary-foreground'
                    : 'mr-auto bg-muted'
                }`}
              >
                {message.content}
              </div>
            ))
          )}
          {isLoading && <Skeleton className="h-8 w-2/3" />}
        </div>
        <div className="flex items-end gap-2 border-t p-3">
          <Textarea
            value={input}
            onChange={(event) => setInput(event.target.value)}
            onKeyDown={(event) => {
              if (event.key === 'Enter' && !event.shiftKey) {
                event.preventDefault();
                void send();
              }
            }}
            placeholder="Describe the target, paste SO exports, ask for a hook plan…"
            className="min-h-10 flex-1"
          />
          <Button onClick={() => void send()} disabled={isLoading || !input.trim()}>
            Send
          </Button>
        </div>
      </Card>
      {error && (
        <Alert variant="destructive">
          <AlertTitle>Request failed</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
    </div>
  );
}

function XposedProject() {
  const files = [
    'android/app/src/main/AndroidManifest.xml',
    'android/app/src/main/assets/xposed_init',
    'android/app/src/main/kotlin/com/jsxposed/x/MainHook.kt',
    'android/app/src/main/kotlin/com/jsxposed/x/NativeProvider.kt',
    'android/app/src/api100/resources/META-INF/xposed/module.prop',
    'android/app/src/api101/resources/META-INF/xposed/module.prop',
    'lib/pigeons/project.dart',
    'lib/features/xposed/visual_editor.dart',
  ];
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Xposed project workspace</h3>
        <Badge variant="outline">read-only preview</Badge>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Project files</CardTitle>
          <CardDescription>
            Shared shell, hook core and native bridge sources used by the Xposed module.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-1.5">
          {files.map((file) => (
            <div
              key={file}
              className="flex items-center gap-2 rounded-md border px-3 py-2 font-mono text-xs"
            >
              <FileJson className="size-3.5 text-muted-foreground" />
              {file}
            </div>
          ))}
        </CardContent>
      </Card>
      <Alert>
        <AlertTitle>Code editor</AlertTitle>
        <AlertDescription>
          The full editor, visual editor and hook bundle manager ship with the Android
          build. This web build keeps the project structure available for reference.
        </AlertDescription>
      </Alert>
    </div>
  );
}

function FridaProject() {
  const scripts = [
    { name: 'anti-screenshot.js', target: 'com.example.app' },
    { name: 'root-bypass.js', target: 'com.example.app' },
    { name: 'telemetry-block.js', target: 'global' },
  ];
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Frida project</h3>
        <Badge variant="outline">scripts</Badge>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Hook scripts</CardTitle>
          <CardDescription>
            Manage scripts, switch targets and bundle hooks for the Frida runtime.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-1.5">
          {scripts.map((script) => (
            <div
              key={script.name}
              className="flex items-center justify-between rounded-md border px-3 py-2 font-mono text-xs"
            >
              <span>{script.name}</span>
              <Badge variant="secondary">{script.target}</Badge>
            </div>
          ))}
        </CardContent>
      </Card>
      <Alert>
        <AlertTitle>Runtime required</AlertTitle>
        <AlertDescription>
          Script execution needs the Frida/Zygisk runtime on a device. The web build lists
          your scripts and targets so the same project travels with you.
        </AlertDescription>
      </Alert>
    </div>
  );
}

function Repository() {
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Repository</h3>
        <Badge variant="outline">community</Badge>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Frida module repository</CardTitle>
          <CardDescription>
            Shared hook modules published by the community. Browse and clone modules into
            your Frida project.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            The module repository is a placeholder in this build. Connect an MCP server in
            Settings → MCP to browse external module registries, or add a skill in
            Settings → Skills to automate module discovery.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export function Project() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') ?? 'quick';

  return (
    <div className="container py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Project</h1>
        <p className="text-sm text-muted-foreground">
          Quick functions, AI Reverse, Xposed and Frida workspaces, and the community
          repository.
        </p>
      </div>
      <Tabs value={tab} onValueChange={(value) => setSearchParams({ tab: value })}>
        <TabsList className="w-full justify-start overflow-x-auto">
          {TABS.map((item) => (
            <TabsTrigger key={item.value} value={item.value} className="gap-1.5">
              {item.value === 'quick' && <Zap className="size-4" />}
              {item.value === 'ai' && <Bot className="size-4" />}
              {item.value === 'xposed' && <Terminal className="size-4" />}
              {item.value === 'frida' && <Wrench className="size-4" />}
              {item.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="quick" className="mt-4">
          <QuickFunctions />
        </TabsContent>
        <TabsContent value="ai" className="mt-4">
          <AiReverse />
        </TabsContent>
        <TabsContent value="xposed" className="mt-4">
          <XposedProject />
        </TabsContent>
        <TabsContent value="frida" className="mt-4">
          <FridaProject />
        </TabsContent>
        <TabsContent value="repository" className="mt-4">
          <Repository />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default Project;
