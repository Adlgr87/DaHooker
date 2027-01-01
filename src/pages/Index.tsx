import { useSeoMeta } from '@unhead/react';
import { Capacitor } from '@capacitor/core';
import { Link } from 'react-router-dom';
import { AppHeader } from '@/components/AppHeader';
import { useEffect, useState, type ReactNode } from 'react';

import { useAgentState } from '@/hooks/useAgentState';
import { usePrivileges } from '@/hooks/usePrivileges';
import { useToolchain } from '@/hooks/useToolchain';
import { useXposed } from '@/hooks/useXposed';
import { TOOLS } from '@/lib/toolchain';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import {
  Bot,
  Box,
  Bug,
  Cpu,
  FileText,
  Layers,
  Plug,
  Settings,
  Shield,
  Sparkles,
  Terminal,
  Wrench,
  Zap,
} from 'lucide-react';

const projectEntries = [
  {
    icon: Zap,
    title: 'Quick Functions',
    description: 'One-tap toggles for common hook-related helpers.',
    tab: 'quick',
  },
  {
    icon: Sparkles,
    title: 'AI Reverse',
    description: 'Chat with your own LLM about APK context and SO analysis.',
    tab: 'ai',
  },
  {
    icon: Terminal,
    title: 'Xposed Project',
    description: 'Self-process hook lab and module diagnostics.',
    tab: 'xposed',
  },
  {
    icon: Wrench,
    title: 'Frida Project',
    description: 'Frida server control and AI-assisted scripting.',
    tab: 'frida',
  },
  {
    icon: Box,
    title: 'Repository',
    description: 'External module registry guidance (placeholder).',
    tab: 'repository',
  },
];

function PrivilegeCard({
  icon: Icon,
  name,
  description,
  badge,
  actions,
}: {
  icon: typeof Shield;
  name: string;
  description: string;
  badge: ReactNode;
  actions?: ReactNode;
}) {
  return (
    <Card className="gap-3">
      <CardHeader className="gap-2">
        <div className="flex items-center justify-between">
          <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
            <Icon className="size-5" />
          </span>
          {badge}
        </div>
        <CardTitle className="text-base">{name}</CardTitle>
        <CardDescription className="text-xs">{description}</CardDescription>
        {actions && <div className="flex flex-wrap gap-2 pt-1">{actions}</div>}
      </CardHeader>
    </Card>
  );
}

const Index = () => {
  useSeoMeta({
    title: 'DaHooker — Android Xposed, Frida and AI Reverse toolkit',
    description:
      'An Android toolkit for Xposed/LSPosed hook labs, Frida, root/Shizuku execution and AI-assisted reverse engineering. Bring your own LLM, add agent skills, and connect via MCP.',
  });

  const { state } = useAgentState();
  const llm = state.llm;
  const privileges = usePrivileges();
  const xposed = useXposed();
  const toolchain = useToolchain();
  const [command, setCommand] = useState('id');
  const [termuxMessage, setTermuxMessage] = useState<string | null>(null);

  useEffect(() => {
    void privileges.refresh();
    void xposed.refresh();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const root = privileges.check?.root ?? false;
  const shizukuRunning = privileges.check?.shizukuRunning ?? false;
  const shizukuPermission = privileges.check?.shizukuPermission ?? 'unavailable';
  const xposedLoaded = xposed.state?.loaded ?? false;
  const fridaDetected = xposed.frameworks.some((framework) => framework.label === 'Frida');
  const zygiskDetected = xposed.frameworks.some((framework) =>
    ['Magisk', 'KernelSU', 'APatch', 'Zygisk'].includes(framework.label),
  );

  const runCommand = async () => {
    const trimmed = command.trim();
    if (!trimmed) return;
    await privileges.exec('sh', ['-c', trimmed]);
  };

  const testTermux = async () => {
    if (!xposed.isNative) return;
    setTermuxMessage(null);
    try {
      const result = await xposed.runInTermux('echo connected-from-dahooker');
      if (!result) {
        setTermuxMessage('Command cancelled.');
        return;
      }
      const output = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
      setTermuxMessage(`exit=${result.exitCode ?? 'unknown'}${output ? `\n${output}` : ''}`);
    } catch (error) {
      setTermuxMessage(error instanceof Error ? error.message : 'Termux bridge test failed.');
    }
  };

  return (
    <div className="min-h-screen bg-background">
      <AppHeader />
      <main id="main-content">

      <main id="main-content" tabIndex={-1}>
      {/* Hero */}
      <section className="relative overflow-hidden border-b">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/10 via-transparent to-primary/5" />
        <div className="container relative py-14">
          <div className="mx-auto max-w-3xl text-center">
            <Badge variant="secondary" className="mb-4">
              Free Android toolkit · root + Shizuku
            </Badge>
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
              DaHooker
            </h1>
            <p className="mt-4 text-lg text-muted-foreground">
              A free, permissionless toolkit for Xposed/LSPosed, Frida and AI-assisted
              reverse engineering — running with root or Shizuku, with your own LLM,
              agent skills and MCP connections. No subscriptions, no lock-in.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Button asChild size="lg">
                <Link to="/projects">Open projects</Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link to="/setup">
                  <Shield className="size-4" />
                  Check device setup
                </Link>
              </Button>
              <Button asChild size="lg" variant="outline">
                <Link to="/settings?tab=skills">
                  <FileText className="size-4" />
                  Agent skills
                </Link>
              </Button>
            </div>
          </div>
        </div>
      </section>

      {/* Status cards */}
      <section className="container py-10">
        <h2 className="mb-4 text-xl font-semibold">Home status</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3 xl:grid-cols-6">
          <PrivilegeCard
            icon={Bot}
            name="AI"
            description={
              llm
                ? `${llm.provider} · ${llm.model}`
                : 'BYOK LLM assistant. Bring your own provider, key and model.'
            }
            badge={<Badge variant={llm ? 'default' : 'secondary'}>{llm ? 'BYOK' : 'Not set'}</Badge>}
          />
          <PrivilegeCard
            icon={Shield}
            name="Root"
            description={
              privileges.isNative
                ? root
                  ? 'Root detected — privileged shell available.'
                  : 'Root was not verified on this device.'
                : 'Root detection status for the current environment.'
            }
            badge={
              <Badge variant={privileges.isNative ? (root ? 'default' : 'destructive') : 'outline'}>
                {privileges.isNative ? (root ? 'Rooted' : 'No root') : 'Web build'}
              </Badge>
            }
            actions={
              privileges.isNative ? (
                <Button variant="ghost" size="sm" onClick={() => void privileges.refresh()}>
                  Re-check
                </Button>
              ) : undefined
            }
          />
          <PrivilegeCard
            icon={Zap}
            name="Shizuku"
            description={
              !privileges.isNative
                ? 'Shizuku privileged bridge (no root needed).'
                : shizukuRunning
                  ? shizukuPermission === 'granted'
                    ? 'Connected — privileged execution ready.'
                    : 'Running — permission required.'
                  : 'Not running. Start Shizuku via wireless debugging or root.'
            }
            badge={
              <Badge
                variant={
                  !privileges.isNative
                    ? 'outline'
                    : shizukuRunning && shizukuPermission === 'granted'
                      ? 'default'
                      : 'secondary'
                }
              >
                {!privileges.isNative
                  ? 'Web build'
                  : shizukuRunning
                    ? shizukuPermission
                    : 'Offline'}
              </Badge>
            }
            actions={
              privileges.isNative ? (
                <>
                  <Button
                    variant="outline"
                    size="sm"
                    onClick={() => void privileges.requestShizukuPermission()}
                  >
                    Grant permission
                  </Button>
                  <Button variant="ghost" size="sm" onClick={() => void privileges.openShizukuApp()}>
                    Open Shizuku
                  </Button>
                </>
              ) : undefined
            }
          />
          <PrivilegeCard
            icon={Layers}
            name="Xposed"
            description="Self-process Xposed/LSPosed hook lab status; no third-party injection."
            badge={<Badge variant={!privileges.isNative ? 'outline' : xposedLoaded ? 'default' : 'secondary'}>{!privileges.isNative ? 'Web build' : xposedLoaded ? 'Loaded' : 'Not loaded'}</Badge>}
          />
          <PrivilegeCard
            icon={Bug}
            name="Frida"
            description="Frida instrumentation and server tooling status."
            badge={<Badge variant={!privileges.isNative ? 'outline' : fridaDetected ? 'default' : 'secondary'}>{!privileges.isNative ? 'Web build' : fridaDetected ? 'Detected' : 'Not detected'}</Badge>}
          />
          <PrivilegeCard
            icon={Cpu}
            name="Zygisk module"
            description="Detected Magisk/KernelSU/APatch/Zygisk providers."
            badge={<Badge variant={!privileges.isNative ? 'outline' : zygiskDetected ? 'default' : 'secondary'}>{!privileges.isNative ? 'Web build' : zygiskDetected ? 'Detected' : 'Not detected'}</Badge>}
          />
        </div>
      </section>

      {/* Privileged shell */}
      <section className="container pb-12">
        <Card>
          <CardHeader>
            <CardTitle className="text-base">Privileged shell</CardTitle>
            <CardDescription>
              {privileges.isNative
                ? 'Commands run through Shizuku when available, falling back to root (su), then to the normal shell.'
                : 'Available in the native Android app. Build the APK to run commands with root or Shizuku.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-3">
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                id="privileged-command"
                value={command}
                onChange={(event) => setCommand(event.target.value)}
                onKeyDown={(event) => {
                  if (event.key === 'Enter') void runCommand();
                }}
                placeholder="id, getprop ro.build.version.release, pm list packages…"
                className="font-mono text-xs"
                disabled={!privileges.isNative}
                aria-label="Privileged shell command"
              />
              <Button
                onClick={() => void runCommand()}
                disabled={!privileges.isNative || privileges.busy || !command.trim()}
                className="shrink-0"
              >
                {privileges.busy ? 'Running…' : 'Run'}
              </Button>
            </div>
            {privileges.error && (
              <p className="text-sm text-destructive">{privileges.error}</p>
            )}
            {privileges.result && (
              <div className="space-y-1">
                <div className="flex items-center gap-2 text-xs text-muted-foreground">
                  <Badge variant="outline">{privileges.result.shell}</Badge>
                  <span>exit {privileges.result.exitCode}</span>
                  {privileges.result.timedOut && <Badge variant="destructive">timed out</Badge>}
                  {privileges.result.truncated && <Badge variant="secondary">truncated</Badge>}
                </div>
                <pre className="max-h-72 overflow-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap">
                  {privileges.result.stdout}
                  {privileges.result.stderr}
                </pre>
              </div>
            )}
          </CardContent>
        </Card>
      </section>

      {/* Hooking framework */}
      <section className="container pb-12">
        <h2 className="mb-4 text-xl font-semibold">Hooking framework</h2>
        <div className="grid gap-4 md:grid-cols-3">
          <Card>
            <CardHeader>
              <CardTitle className="text-base">LSPosed / Vector</CardTitle>
              <CardDescription>
                Hooking frameworks and tools detected on the device.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-3">
              {xposed.frameworks.length === 0 ? (
                <p className="text-sm text-muted-foreground">
                  No frameworks detected (LSPosed, Vector, Xposed, EdXposed, Magisk,
                  KernelSU, APatch, Zygisk, Shizuku, Termux or Frida).
                </p>
              ) : (
                <div className="flex flex-wrap gap-2">
                  {xposed.frameworks.map((fw) => (
                    <Badge key={fw.package} variant="outline">
                      {fw.label} {fw.versionName}
                    </Badge>
                  ))}
                </div>
              )}
              <div className="flex flex-wrap gap-2">
                <Button variant="outline" size="sm" onClick={() => void xposed.refresh()}>
                  Re-scan
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void xposed.openApp('org.lsposed.manager')}
                >
                  Open LSPosed
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void xposed.openApp('io.github.jingmatrix.vector')}
                >
                  Open Vector
                </Button>
              </div>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Xposed module</CardTitle>
              <CardDescription>
                Estado del módulo integrado cuando LSPosed/Vector lo carga en este proceso.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div>
                State:{' '}
                {xposed.state?.loaded ? (
                  <Badge variant="default">Loaded</Badge>
                ) : (
                  <Badge variant="secondary">Not loaded</Badge>
                )}
              </div>
              <div className="text-muted-foreground">
                Hooks: {xposed.state?.hooks?.join(', ') || 'none'}
              </div>
              <Link to="/projects?tab=quick">
                <Button variant="outline" size="sm">
                  Manage Quick Functions
                </Button>
              </Link>
            </CardContent>
          </Card>
          <Card>
            <CardHeader>
              <CardTitle className="text-base">Termux</CardTitle>
              <CardDescription>
                Native execution inside Termux (Termux:Tasker) for reverse-engineering tools.
              </CardDescription>
            </CardHeader>
            <CardContent className="space-y-2 text-sm">
              <div>
                {xposed.frameworks.some((fw) => fw.package === 'com.termux') ? (
                  <Badge variant="default">Installed</Badge>
                ) : (
                  <Badge variant="secondary">Not detected</Badge>
                )}
              </div>
              <p className="text-xs text-muted-foreground">
                Install Termux and Termux:Tasker from F-Droid. The AI runs commands in
                Termux with <span className="font-mono">run_termux</span>.
              </p>
              <div className="flex flex-wrap gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  onClick={() => void xposed.openApp('com.termux')}
                >
                  Open Termux
                </Button>
                <Button
                  variant="ghost"
                  size="sm"
                  disabled={!xposed.isNative}
                  onClick={() => void testTermux()}
                >
                  Test
                </Button>
              </div>
              {termuxMessage && (
                <p role="status" aria-live="polite" className="whitespace-pre-wrap text-xs text-muted-foreground">
                  {termuxMessage}
                </p>
              )}
            </CardContent>
          </Card>
        </div>
      </section>

      {/* Device toolkit */}
      <section id="toolkit" className="container pb-12">
        <div className="mb-4 flex items-center justify-between">
          <h2 className="text-xl font-semibold">Device toolkit</h2>
          <Button
            variant="outline"
            size="sm"
            onClick={() => void toolchain.verifyAll()}
            disabled={toolchain.verifying}
          >
            {toolchain.verifying ? 'Verifying…' : 'Verify all'}
          </Button>
        </div>
        <div className="grid gap-2 sm:grid-cols-2 lg:grid-cols-3">
          {TOOLS.map((tool) => {
            const status = toolchain.statuses[tool.id] ?? 'unknown';
            return (
              <div
                key={tool.id}
                className="flex min-w-0 items-center justify-between gap-2 rounded-lg border p-3"
              >
                <div className="min-w-0">
                  <div className="break-words text-sm font-medium">{tool.name}</div>
                  <div className="text-xs text-muted-foreground">{tool.target}</div>
                </div>
                <div className="flex shrink-0 items-center gap-2">
                  <Badge
                    variant={
                      status === 'installed'
                        ? 'default'
                        : status === 'missing'
                          ? 'destructive'
                          : 'secondary'
                    }
                  >
                    {status === 'installed' ? 'OK' : status === 'missing' ? 'Missing' : status === 'checking' ? '…' : '—'}
                  </Badge>
                  <Button
                    variant="ghost"
                    size="sm"
                    disabled={toolchain.busyId === tool.id || !privileges.isNative}
                    onClick={() => void toolchain.install(tool)}
                  >
                    Install
                  </Button>
                </div>
              </div>
            );
          })}
        </div>
      </section>

      {/* Project entries */}
      <section className="container pb-14">
        <h2 className="mb-4 text-xl font-semibold">Project entries</h2>
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
          {projectEntries.map((entry) => (
            <Link
              key={entry.title}
              to={`/projects?tab=${entry.tab}`}
              className="block transition-colors hover:border-primary/60"
            >
              <Card className="h-full">
                <CardHeader>
                  <div className="flex items-center gap-3">
                    <span className="flex size-10 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <entry.icon className="size-5" />
                    </span>
                    <div>
                      <CardTitle className="text-base">{entry.title}</CardTitle>
                      <CardDescription className="text-xs">
                        {entry.description}
                      </CardDescription>
                    </div>
                  </div>
                </CardHeader>
              </Card>
            </Link>
          ))}
        </div>
      </section>

      {/* Agent capabilities */}
      <section className="border-t bg-muted/30">
        <div className="container grid gap-6 py-12 sm:grid-cols-3">
          <div>
            <div className="mb-2 flex items-center gap-2 font-medium">
              <Sparkles className="size-4 text-primary" /> Your LLM, your rules
            </div>
            <p className="text-sm text-muted-foreground">
              Connect OpenAI-compatible, Anthropic, Hugging Face Inference or a local
              GGUF model through llama.cpp. Nothing leaves the device except requests
              to the provider you choose.
            </p>
          </div>
          <div>
            <div className="mb-2 flex items-center gap-2 font-medium">
              <FileText className="size-4 text-primary" /> Agent skills
            </div>
            <p className="text-sm text-muted-foreground">
              Add skills as plain text, Markdown, YAML or JSON — or import them from
              a URL. Skills power your agentic executions.
            </p>
          </div>
          <div>
            <div className="mb-2 flex items-center gap-2 font-medium">
              <Plug className="size-4 text-primary" /> MCP HTTP client
            </div>
            <p className="text-sm text-muted-foreground">
              Connect Streamable HTTP MCP servers and approve their tools before execution.
              SSE/stdio configs are stored for export; the downloaded manifest is redacted.
            </p>
          </div>
        </div>
      </section>

      </main>

      <footer className="border-t">
        <div className="container flex flex-col items-center justify-between gap-3 py-6 text-sm text-muted-foreground sm:flex-row">
          <span>DaHooker — Android reverse-engineering toolkit.</span>
          <span className="flex items-center gap-2">
            <Link to="/settings" className="inline-flex items-center gap-1 hover:text-foreground">
              <Settings className="size-3.5" /> Settings
            </Link>
            <span>·</span>
            <Link to="/parity" className="hover:text-foreground">
              Parity
            </Link>
            <span>·</span>
            <a
              href="https://shakespeare.diy"
              target="_blank"
              rel="noreferrer"
              className="hover:text-foreground"
            >
              Vibed with Shakespeare
            </a>
          </span>
        </div>
      </footer>
    </div>
  );
};

export default Index;
