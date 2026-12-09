import { useSearchParams } from 'react-router-dom';
import { useState } from 'react';

import { useAgentState } from '@/components/AgentProvider';
import { useToast } from '@/hooks/useToast';
import {
  buildAgentManifest,
  createAgentId,
  detectSkillFormat,
  downloadJson,
  parseMcpJson,
  parseSkillJson,
  SKILL_FORMATS,
  type AgentSkill,
  type LLMConfig,
  type LLMProvider,
  type MCPServer,
  type MCPType,
  type SkillFormat,
} from '@/lib/agentTypes';

import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Label } from '@/components/ui/label';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import {
  Check,
  Copy,
  Download,
  FileText,
  Globe,
  Plug,
  Plus,
  Sparkles,
  Trash2,
} from 'lucide-react';

const LLM_PROVIDERS: Array<{ value: LLMProvider; label: string; placeholder: string }> = [
  {
    value: 'openai',
    label: 'OpenAI-compatible',
    placeholder: 'https://api.openai.com/v1',
  },
  { value: 'anthropic', label: 'Anthropic', placeholder: 'https://api.anthropic.com' },
  { value: 'custom', label: 'Custom endpoint', placeholder: 'https://your-llm.example.com/v1' },
];

const emptyLLM: LLMConfig = {
  provider: 'openai',
  baseUrl: 'https://api.openai.com/v1',
  apiKey: '',
  model: '',
  systemPrompt: '',
};

const selectClass =
  'h-9 w-full rounded-md border border-input bg-transparent px-3 text-sm shadow-xs outline-none focus-visible:border-ring focus-visible:ring-[3px] focus-visible:ring-ring/50 disabled:cursor-not-allowed disabled:opacity-50';

function LlmSettings() {
  const { state, setLLM } = useAgentState();
  const { toast } = useToast();
  const [form, setForm] = useState<LLMConfig>(() => state.llm ?? emptyLLM);
  const [testing, setTesting] = useState(false);
  const [testResult, setTestResult] = useState<{ ok: boolean; message: string } | null>(null);

  const update = <K extends keyof LLMConfig>(key: K, value: LLMConfig[K]) => {
    setForm((prev) => ({ ...prev, [key]: value }));
  };

  const providerMeta = LLM_PROVIDERS.find((item) => item.value === form.provider);

  const save = () => {
    if (!form.baseUrl.trim() || !form.model.trim()) {
      toast({
        variant: 'destructive',
        title: 'Missing fields',
        description: 'Base URL and model are required.',
      });
      return;
    }
    setLLM({ ...form, baseUrl: form.baseUrl.trim(), model: form.model.trim() });
    toast({
      title: 'LLM saved',
      description: `${providerMeta?.label ?? form.provider} · ${form.model}`,
    });
  };

  const testConnection = async () => {
    setTesting(true);
    setTestResult(null);
    try {
      if (!form.baseUrl.trim()) {
        throw new Error('Base URL is required');
      }
      const base = form.baseUrl.replace(/\/+$/, '');
      const headers: Record<string, string> = {};
      if (form.apiKey.trim()) {
        if (form.provider === 'anthropic') {
          headers['x-api-key'] = form.apiKey.trim();
          headers['anthropic-version'] = '2023-06-01';
        } else {
          headers.Authorization = `Bearer ${form.apiKey.trim()}`;
        }
      }
      const endpoint =
        form.provider === 'anthropic' ? `${base}/v1/models` : `${base}/models`;
      const response = await fetch(endpoint, { headers });
      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`);
      }
      const data = (await response.json()) as { data?: unknown[] };
      const count = Array.isArray(data.data) ? data.data.length : null;
      setTestResult({
        ok: true,
        message: count === null ? 'Connection OK' : `Connection OK — ${count} model(s) available`,
      });
    } catch (error) {
      setTestResult({
        ok: false,
        message: error instanceof Error ? error.message : 'Connection failed',
      });
    } finally {
      setTesting(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-medium">Bring your own LLM (BYOK)</h3>
          <p className="text-sm text-muted-foreground">
            Use any OpenAI-compatible endpoint, Anthropic, or your own server. Your key
            stays in this browser.
          </p>
        </div>
        <Badge variant={state.llm ? 'default' : 'secondary'}>
          {state.llm ? 'Configured' : 'Not configured'}
        </Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Provider</CardTitle>
          <CardDescription>
            Choose the provider, then paste the endpoint, API key and model name.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="llm-provider">Provider</Label>
              <select
                id="llm-provider"
                className={selectClass}
                value={form.provider}
                onChange={(event) => {
                  const provider = event.target.value as LLMProvider;
                  const meta = LLM_PROVIDERS.find((item) => item.value === provider);
                  update('provider', provider);
                  if (meta && !form.baseUrl.trim()) update('baseUrl', meta.placeholder);
                }}
              >
                {LLM_PROVIDERS.map((item) => (
                  <option key={item.value} value={item.value}>
                    {item.label}
                  </option>
                ))}
              </select>
            </div>
            <div className="space-y-2">
              <Label htmlFor="llm-model">Model</Label>
              <Input
                id="llm-model"
                value={form.model}
                onChange={(event) => update('model', event.target.value)}
                placeholder="gpt-4o-mini / claude-sonnet-4 / llama-3.1-70b"
              />
            </div>
          </div>

          <div className="space-y-2">
            <Label htmlFor="llm-base">Base URL</Label>
            <Input
              id="llm-base"
              value={form.baseUrl}
              onChange={(event) => update('baseUrl', event.target.value)}
              placeholder={providerMeta?.placeholder}
            />
          </div>

          <div className="space-y-2">
            <Label htmlFor="llm-key">API key</Label>
            <Input
              id="llm-key"
              type="password"
              value={form.apiKey}
              onChange={(event) => update('apiKey', event.target.value)}
              placeholder="sk-…"
              autoComplete="off"
            />
            <p className="text-xs text-muted-foreground">
              Stored only in your browser (localStorage). Nothing is proxied by this app.
            </p>
          </div>

          <div className="space-y-2">
            <Label htmlFor="llm-system">System prompt (optional)</Label>
            <Textarea
              id="llm-system"
              value={form.systemPrompt}
              onChange={(event) => update('systemPrompt', event.target.value)}
              placeholder="You are a reverse-engineering assistant…"
              className="min-h-20"
            />
          </div>

          <div className="flex flex-wrap items-center gap-2">
            <Button onClick={save}>
              <Check className="size-4" /> Save LLM
            </Button>
            <Button variant="outline" onClick={() => void testConnection()} disabled={testing}>
              {testing ? 'Testing…' : 'Test connection'}
            </Button>
            {state.llm && (
              <Button variant="ghost" onClick={() => setLLM(null)}>
                <Trash2 className="size-4" /> Remove
              </Button>
            )}
          </div>

          {testResult && (
            <Alert variant={testResult.ok ? 'default' : 'destructive'}>
              <AlertTitle>{testResult.ok ? 'Connected' : 'Connection failed'}</AlertTitle>
              <AlertDescription>{testResult.message}</AlertDescription>
            </Alert>
          )}
        </CardContent>
      </Card>
    </div>
  );
}

function SkillsSettings() {
  const { state, addSkill, removeSkill } = useAgentState();
  const { toast } = useToast();

  const [name, setName] = useState('');
  const [description, setDescription] = useState('');
  const [format, setFormat] = useState<SkillFormat>('text');
  const [content, setContent] = useState('');

  const [jsonText, setJsonText] = useState('');
  const [jsonOpen, setJsonOpen] = useState(false);

  const [url, setUrl] = useState('');
  const [urlFormat, setUrlFormat] = useState<'auto' | SkillFormat>('auto');

  const addManual = () => {
    if (!name.trim() || !content.trim()) {
      toast({
        variant: 'destructive',
        title: 'Missing fields',
        description: 'Skill name and content are required.',
      });
      return;
    }
    addSkill({
      id: createAgentId('skill'),
      name: name.trim(),
      description: description.trim(),
      format,
      content,
      source: 'manual',
    });
    setName('');
    setDescription('');
    setContent('');
    toast({ title: 'Skill added', description: `${name.trim()} (${format})` });
  };

  const importJson = () => {
    if (!jsonText.trim()) return;
    try {
      const skills = parseSkillJson(jsonText);
      skills.forEach((skill) => addSkill(skill));
      toast({
        title: 'Skills imported',
        description: `${skills.length} skill(s) from JSON`,
      });
      setJsonText('');
      setJsonOpen(false);
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Invalid skill JSON',
        description: error instanceof Error ? error.message : 'Could not parse JSON',
      });
    }
  };

  const importUrl = async () => {
    if (!url.trim()) return;
    try {
      const response = await fetch(url.trim());
      if (!response.ok) {
        throw new Error(`${response.status} ${response.statusText}`);
      }
      const text = await response.text();
      let skill: AgentSkill;
      try {
        const parsed = parseSkillJson(text);
        parsed.forEach((item) => addSkill(item));
        toast({ title: 'Skills imported', description: `${parsed.length} skill(s) from URL` });
        setUrl('');
        return;
      } catch {
        // Not a skill JSON document — treat as a plain-text skill.
      }
      const detected = urlFormat === 'auto' ? detectSkillFormat(text) : urlFormat;
      const derivedName =
        url.split('/').filter(Boolean).pop()?.replace(/\.[a-z0-9]+$/i, '') || 'remote-skill';
      skill = {
        id: createAgentId('skill'),
        name: derivedName,
        description: `Imported from ${url.trim()}`,
        format: detected,
        content: text,
        source: 'url',
      };
      addSkill(skill);
      toast({ title: 'Skill imported', description: `${skill.name} (${detected})` });
      setUrl('');
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Import failed',
        description: error instanceof Error ? error.message : 'Could not fetch URL',
      });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-medium">Agent skills</h3>
          <p className="text-sm text-muted-foreground">
            Add skills as plain text, Markdown, YAML or JSON — or import them from a URL.
            Skills drive agentic executions.
          </p>
        </div>
        <Badge variant="secondary">{state.skills.length} skill(s)</Badge>
      </div>

      {state.skills.length > 0 && (
        <div className="space-y-2">
          {state.skills.map((skill) => (
            <Card key={skill.id} className="gap-2">
              <CardHeader className="gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="text-sm">{skill.name}</CardTitle>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{skill.format}</Badge>
                    <Badge variant="secondary">{skill.source}</Badge>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      onClick={() => {
                        removeSkill(skill.id);
                        toast({ title: 'Skill removed', description: skill.name });
                      }}
                      aria-label={`Remove ${skill.name}`}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
                {skill.description && (
                  <CardDescription className="text-xs">{skill.description}</CardDescription>
                )}
              </CardHeader>
              <CardContent>
                <pre className="max-h-32 overflow-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap">
                  {skill.content}
                </pre>
              </CardContent>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Add a skill</CardTitle>
          <CardDescription>
            Write the skill content directly, then pick the format that best fits it.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="grid gap-4 sm:grid-cols-2">
            <div className="space-y-2">
              <Label htmlFor="skill-name">Name</Label>
              <Input
                id="skill-name"
                value={name}
                onChange={(event) => setName(event.target.value)}
                placeholder="apk-context-extractor"
              />
            </div>
            <div className="space-y-2">
              <Label htmlFor="skill-format">Format</Label>
              <select
                id="skill-format"
                className={selectClass}
                value={format}
                onChange={(event) => setFormat(event.target.value as SkillFormat)}
              >
                {SKILL_FORMATS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
            </div>
          </div>
          <div className="space-y-2">
            <Label htmlFor="skill-description">Description (optional)</Label>
            <Input
              id="skill-description"
              value={description}
              onChange={(event) => setDescription(event.target.value)}
              placeholder="What this skill does"
            />
          </div>
          <div className="space-y-2">
            <Label htmlFor="skill-content">Content</Label>
            <Textarea
              id="skill-content"
              value={content}
              onChange={(event) => setContent(event.target.value)}
              placeholder={
                format === 'json'
                  ? '{ "steps": ["…"] }'
                  : format === 'yaml'
                    ? 'name: my-skill\nsteps:\n  - …'
                    : format === 'markdown'
                      ? '# My skill\n\nInstructions…'
                      : 'Plain-text instructions for the agent…'
              }
              className="min-h-32 font-mono text-xs"
            />
          </div>
          <Button onClick={addManual}>
            <Plus className="size-4" /> Add skill
          </Button>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Import from JSON or URL</CardTitle>
          <CardDescription>
            Paste a skill JSON document (single object or array) or fetch a skill from a
            URL. URLs that return JSON are parsed as skill documents; anything else is
            stored as text in the detected format.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {jsonOpen && (
            <div className="space-y-2">
              <Label htmlFor="skill-json">Skill JSON</Label>
              <Textarea
                id="skill-json"
                value={jsonText}
                onChange={(event) => setJsonText(event.target.value)}
                placeholder='{ "name": "my-skill", "description": "…", "format": "json", "content": "…" }'
                className="min-h-28 font-mono text-xs"
              />
              <div className="flex gap-2">
                <Button onClick={importJson} disabled={!jsonText.trim()}>
                  Import JSON
                </Button>
                <Button variant="ghost" onClick={() => setJsonOpen(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
          {!jsonOpen && (
            <Button variant="outline" onClick={() => setJsonOpen(true)}>
              <FileText className="size-4" /> Import from JSON
            </Button>
          )}

          <div className="space-y-2">
            <Label htmlFor="skill-url">Import from URL</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="skill-url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://example.com/skills/my-skill.json"
                className="flex-1"
              />
              <select
                className={`${selectClass} sm:w-36`}
                value={urlFormat}
                onChange={(event) =>
                  setUrlFormat(event.target.value as 'auto' | SkillFormat)
                }
                aria-label="Format for URL import"
              >
                <option value="auto">auto-detect</option>
                {SKILL_FORMATS.map((item) => (
                  <option key={item} value={item}>
                    {item}
                  </option>
                ))}
              </select>
              <Button variant="outline" onClick={() => void importUrl()} disabled={!url.trim()}>
                <Globe className="size-4" /> Import URL
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>
    </div>
  );
}

function McpSettings() {
  const { state, addMcpServer, removeMcpServer } = useAgentState();
  const { toast } = useToast();

  const [jsonText, setJsonText] = useState('');
  const [jsonOpen, setJsonOpen] = useState(false);
  const [url, setUrl] = useState('');
  const [urlType, setUrlType] = useState<MCPType>('http');

  const appUrl = typeof window !== 'undefined' ? window.location.origin : '';
  const manifestUrl = `${appUrl}/agent.json`;

  const importJson = () => {
    if (!jsonText.trim()) return;
    try {
      const servers = parseMcpJson(jsonText);
      servers.forEach((server) => addMcpServer(server));
      toast({ title: 'MCP servers added', description: `${servers.length} server(s)` });
      setJsonText('');
      setJsonOpen(false);
    } catch (error) {
      toast({
        variant: 'destructive',
        title: 'Invalid MCP JSON',
        description: error instanceof Error ? error.message : 'Could not parse JSON',
      });
    }
  };

  const addUrl = () => {
    if (!url.trim()) return;
    const server: MCPServer = {
      id: createAgentId('mcp'),
      name: url.trim(),
      type: urlType,
      url: url.trim(),
    };
    addMcpServer(server);
    toast({ title: 'MCP server added', description: `${urlType} · ${url.trim()}` });
    setUrl('');
  };

  const copy = async (value: string, label: string) => {
    try {
      await navigator.clipboard.writeText(value);
      toast({ title: `${label} copied`, description: value });
    } catch {
      toast({ variant: 'destructive', title: 'Copy failed', description: value });
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-medium">MCP connections</h3>
          <p className="text-sm text-muted-foreground">
            Connect this app to your MCP servers, and let remote agents connect to the
            app through the URL and JSON manifest below.
          </p>
        </div>
        <Badge variant="secondary">{state.mcpServers.length} server(s)</Badge>
      </div>

      {state.mcpServers.length > 0 && (
        <div className="space-y-2">
          {state.mcpServers.map((server) => (
            <Card key={server.id} className="gap-2">
              <CardHeader className="gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="font-mono text-sm">{server.name}</CardTitle>
                  <div className="flex items-center gap-2">
                    <Badge variant="outline">{server.type}</Badge>
                    <Button
                      variant="ghost"
                      size="icon"
                      className="size-8"
                      onClick={() => {
                        removeMcpServer(server.id);
                        toast({ title: 'MCP server removed', description: server.name });
                      }}
                      aria-label={`Remove ${server.name}`}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                </div>
                <CardDescription className="font-mono text-xs">
                  {server.type === 'stdio'
                    ? `${server.command} ${(server.args ?? []).join(' ')}`.trim()
                    : server.url}
                </CardDescription>
              </CardHeader>
            </Card>
          ))}
        </div>
      )}

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Add MCP server</CardTitle>
          <CardDescription>
            Paste an MCP server JSON document (single object or array) or add a remote
            server by URL (Streamable HTTP or SSE).
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {jsonOpen && (
            <div className="space-y-2">
              <Label htmlFor="mcp-json">MCP server JSON</Label>
              <Textarea
                id="mcp-json"
                value={jsonText}
                onChange={(event) => setJsonText(event.target.value)}
                placeholder='{ "name": "filesystem", "type": "stdio", "command": "npx", "args": ["-y", "@modelcontextprotocol/server-filesystem"] }'
                className="min-h-28 font-mono text-xs"
              />
              <div className="flex gap-2">
                <Button onClick={importJson} disabled={!jsonText.trim()}>
                  Import JSON
                </Button>
                <Button variant="ghost" onClick={() => setJsonOpen(false)}>
                  Cancel
                </Button>
              </div>
            </div>
          )}
          {!jsonOpen && (
            <Button variant="outline" onClick={() => setJsonOpen(true)}>
              <FileText className="size-4" /> Add via JSON
            </Button>
          )}

          <div className="space-y-2">
            <Label htmlFor="mcp-url">Add via URL</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="mcp-url"
                value={url}
                onChange={(event) => setUrl(event.target.value)}
                placeholder="https://mcp.example.com/mcp"
                className="flex-1"
              />
              <select
                className={`${selectClass} sm:w-32`}
                value={urlType}
                onChange={(event) => setUrlType(event.target.value as MCPType)}
                aria-label="MCP transport type"
              >
                <option value="http">http</option>
                <option value="sse">sse</option>
              </select>
              <Button variant="outline" onClick={addUrl} disabled={!url.trim()}>
                <Plus className="size-4" /> Add URL
              </Button>
            </div>
          </div>
        </CardContent>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Remote agent connection</CardTitle>
          <CardDescription>
            Give a remote agent either the URL or the JSON manifest to discover this app,
            its skills, LLM and MCP capabilities.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <div className="space-y-2">
            <Label>App URL</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input readOnly value={appUrl} className="font-mono text-xs" />
              <Button variant="outline" onClick={() => void copy(appUrl, 'App URL')}>
                <Copy className="size-4" /> Copy
              </Button>
            </div>
          </div>
          <div className="space-y-2">
            <Label>Agent manifest URL</Label>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input readOnly value={manifestUrl} className="font-mono text-xs" />
              <Button variant="outline" onClick={() => void copy(manifestUrl, 'Manifest URL')}>
                <Copy className="size-4" /> Copy
              </Button>
            </div>
          </div>
          <div className="flex flex-wrap gap-2">
            <Button
              variant="outline"
              onClick={() => {
                downloadJson('agent.json', buildAgentManifest(state));
                toast({ title: 'Manifest downloaded', description: 'agent.json' });
              }}
            >
              <Download className="size-4" /> Download agent.json
            </Button>
            <Button variant="ghost" onClick={() => void copy(JSON.stringify(buildAgentManifest(state), null, 2), 'Manifest JSON')}>
              <Copy className="size-4" /> Copy manifest JSON
            </Button>
          </div>
          <Alert>
            <AlertTitle>Bidirectional MCP</AlertTitle>
            <AlertDescription>
              This app can act as an MCP client (connect to the servers above) and as an
              MCP-compatible agent endpoint (remote agents use the URL or JSON manifest).
              Skills listed in Settings → Skills are included in the manifest.
            </AlertDescription>
          </Alert>
        </CardContent>
      </Card>
    </div>
  );
}

export function Settings() {
  const [searchParams, setSearchParams] = useSearchParams();
  const tab = searchParams.get('tab') ?? 'llm';

  return (
    <div className="container py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Settings</h1>
        <p className="text-sm text-muted-foreground">
          Configure your LLM, manage agent skills, and wire up MCP connections.
        </p>
      </div>
      <Tabs value={tab} onValueChange={(value) => setSearchParams({ tab: value })}>
        <TabsList className="w-full justify-start overflow-x-auto">
          <TabsTrigger value="llm" className="gap-1.5">
            <Sparkles className="size-4" /> LLM
          </TabsTrigger>
          <TabsTrigger value="skills" className="gap-1.5">
            <FileText className="size-4" /> Skills
          </TabsTrigger>
          <TabsTrigger value="mcp" className="gap-1.5">
            <Plug className="size-4" /> MCP
          </TabsTrigger>
        </TabsList>
        <TabsContent value="llm" className="mt-4">
          <LlmSettings />
        </TabsContent>
        <TabsContent value="skills" className="mt-4">
          <SkillsSettings />
        </TabsContent>
        <TabsContent value="mcp" className="mt-4">
          <McpSettings />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default Settings;
