import { useLocation, useSearchParams } from 'react-router-dom';
import { useEffect, useRef, useState } from 'react';

import { useAgentState } from '@/hooks/useAgentState';
import { usePrivileges } from '@/hooks/usePrivileges';
import { useToolchain } from '@/hooks/useToolchain';
import { useXposed } from '@/hooks/useXposed';
import { runAgentChat, type ChatMessage } from '@/lib/agentTools';
import { downloadTextFile } from '@/lib/downloadFile';
import { getTool, TOOLS } from '@/lib/toolchain';
import { buildSoScript, parseSoOutput, type SoAnalysis } from '@/lib/soAnalysis';

import { AppHeader } from '@/components/AppHeader';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import {
  AlertDialog,
  AlertDialogAction,
  AlertDialogCancel,
  AlertDialogContent,
  AlertDialogDescription,
  AlertDialogFooter,
  AlertDialogHeader,
  AlertDialogTitle,
} from '@/components/ui/alert-dialog';
import { Bot, Download, FileJson, Square, Terminal, Trash2, Wrench, Zap } from 'lucide-react';

const TABS = [
  { value: 'quick', label: 'Quick Functions' },
  { value: 'ai', label: 'AI Reverse' },
  { value: 'xposed', label: 'Xposed Project' },
  { value: 'frida', label: 'Frida Project' },
  { value: 'so', label: 'SO Analysis' },
  { value: 'repository', label: 'Repository' },
] as const;

interface QuickFunction {
  key: string;
  description: string;
}

const quickFunctions: QuickFunction[] = [
  { key: 'injectTip', description: 'Show an injection tip overlay when DaHooker starts.' },
  { key: 'removeScreenshotDetection', description: 'Disable screenshot/capture detection in this process (strip FLAG_SECURE).' },
  { key: 'removeDialogs', description: 'Auto-dismiss dialogs triggered in this process.' },
  { key: 'removeCaptureDetection', description: 'Bypass screen-capture and record detection in this process.' },
  { key: 'modifiedVersion', description: 'Spoof the package version reported inside this process.' },
  { key: 'hideXposed', description: 'Hide Xposed/LSPosed/Vector/Magisk traces inside this process.' },
  { key: 'hideRoot', description: 'Hide root indicators (su, Magisk, busybox) inside this process.' },
  { key: 'hideApps', description: 'Hide selected apps from package queries inside this process.' },
  { key: 'algorithmicTracking', description: 'Neutralize algorithmic tracking and telemetry calls in this process.' },
];

function QuickFunctions({ active }: { active: boolean }) {
  const xposed = useXposed();
  const booleanFunctions = quickFunctions.filter(
    (fn) => fn.key !== 'modifiedVersion' && fn.key !== 'hideApps' && fn.key !== 'hookTargets',
  );
  const [version, setVersion] = useState<string | null>(null);
  const [hiddenApps, setHiddenApps] = useState<string | null>(null);
  const [hookTargets, setHookTargets] = useState<string | null>(null);

  useEffect(() => {
    if (!active) return;
    const timer = window.setTimeout(() => void xposed.refresh(), 0);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [active]);

  const versionValue = version ?? xposed.config.modifiedVersion ?? '';
  const hiddenAppsValue = hiddenApps ?? (xposed.config.hideApps ?? []).join('\n');
  const hookTargetsValue = hookTargets ?? (xposed.config.hookTargets ?? []).join('\n');

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-medium">Quick Functions</h3>
          <p className="text-sm text-muted-foreground">
            Toggle real hooks in this app process. They are written to the module config
            and applied the next time LSPosed/Vector loads DaHooker. Use{' '}
            <span className="font-mono">hookTargets</span> to apply the same hooks inside other
            apps you scope in LSPosed.
          </p>
        </div>
        <Badge variant={xposed.state?.loaded ? 'default' : 'secondary'}>
          {xposed.state?.loaded ? 'Module loaded' : 'Module not loaded'}
        </Badge>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {booleanFunctions.map((fn) => {
          const enabled = Boolean(xposed.config[fn.key as keyof typeof xposed.config]);
          const applied = xposed.state?.hooks?.includes(fn.key) ?? false;
          return (
            <Card key={fn.key} className="gap-2">
              <CardHeader className="gap-1.5">
                <div className="flex items-center justify-between gap-2">
                  <CardTitle className="font-mono text-sm">{fn.key}</CardTitle>
                  <div className="flex items-center gap-1.5">
                    {applied && <Badge variant="default">applied</Badge>}
                    <Button
                      variant={enabled ? 'default' : 'outline'}
                      size="sm"
                      disabled={!xposed.isNative || xposed.busy}
                      onClick={() => void xposed.toggle(fn.key as keyof typeof xposed.config)}
                    >
                      {enabled ? 'Disable' : 'Enable'}
                    </Button>
                  </div>
                </div>
                <CardDescription className="text-xs">{fn.description}</CardDescription>
              </CardHeader>
            </Card>
          );
        })}
      </div>
      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="font-mono text-sm">modifiedVersion</CardTitle>
            <CardDescription className="text-xs">
              Version string reported inside the hooked DaHooker process. Leave empty to disable.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <Input
              value={versionValue}
              onChange={(event) => setVersion(event.target.value)}
              placeholder="9.9.9"
              aria-label="Modified version string"
            />
            <Button
              size="sm"
              disabled={!xposed.isNative || xposed.busy}
              onClick={async () => {
                if (await xposed.updateConfig({ modifiedVersion: versionValue.trim() || undefined })) {
                  setVersion(null);
                }
              }}
            >
              Save version
            </Button>
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="font-mono text-sm">hideApps</CardTitle>
            <CardDescription className="text-xs">
              One package name per line to hide inside the hooked DaHooker process.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <Textarea
              value={hiddenAppsValue}
              onChange={(event) => setHiddenApps(event.target.value)}
              placeholder={'com.example.app\ncom.another.app'}
              className="min-h-20 font-mono text-xs"
              aria-label="Packages to hide, one per line"
            />
            <Button
              size="sm"
              disabled={!xposed.isNative || xposed.busy}
              onClick={async () => {
                const ok = await xposed.updateConfig({
                  hideApps: hiddenAppsValue.split('\n').map((line) => line.trim()).filter(Boolean),
                });
                if (ok) setHiddenApps(null);
              }}
            >
              Save packages
            </Button>
          </CardContent>
        </Card>
        <Card className="gap-3">
          <CardHeader>
            <CardTitle className="font-mono text-sm">hookTargets</CardTitle>
            <CardDescription className="text-xs">
              One package name per line. DaHooker always hooks itself; these extra packages get the
              same Quick Functions hooks when LSPosed/Vector loads the module into them. Add each one
              to the module scope in LSPosed.
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-2">
            <Textarea
              value={hookTargetsValue}
              onChange={(event) => setHookTargets(event.target.value)}
              placeholder={'com.example.app\ncom.another.app'}
              className="min-h-20 font-mono text-xs"
              aria-label="Packages to hook, one per line"
            />
            <Button
              size="sm"
              disabled={!xposed.isNative || xposed.busy}
              onClick={async () => {
                const ok = await xposed.updateConfig({
                  hookTargets: hookTargetsValue.split('\n').map((line) => line.trim()).filter(Boolean),
                });
                if (ok) setHookTargets(null);
              }}
            >
              Save targets
            </Button>
          </CardContent>
        </Card>
      </div>
      <Alert>
        <AlertTitle>Apply hooks</AlertTitle>
        <AlertDescription>
          After toggling, force-stop and reopen this app (or reboot if the system framework
          is scoped) so LSPosed/Vector reloads the module with the new configuration.
        </AlertDescription>
      </Alert>
    </div>
  );
}

function AiReverse({ active, sessionKey }: { active: boolean; sessionKey: string }) {
  const agentState = useAgentState();
  const { state } = agentState;
  const llm = state.llm;
  const privileges = usePrivileges();
  const xposed = useXposed();
  const toolchain = useToolchain();

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [isLoading, setIsLoading] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [approval, setApproval] = useState<{ name: string; args: Record<string, unknown>; sessionKey: string } | null>(null);
  const approvalResolver = useRef<((approved: boolean) => void) | null>(null);
  const abortController = useRef<AbortController | null>(null);

  useEffect(() => () => {
    approvalResolver.current?.(false);
    approvalResolver.current = null;
    abortController.current?.abort();
  }, []);

  useEffect(() => {
    if (active) return;
    approvalResolver.current?.(false);
    approvalResolver.current = null;
    abortController.current?.abort();
    abortController.current = null;
  }, [active]);

  const requestApproval = (request: { name: string; args: Record<string, unknown> }) =>
    new Promise<boolean>((resolve) => {
      approvalResolver.current?.(false);
      approvalResolver.current = resolve;
      setApproval({ ...request, sessionKey });
    });

  const resolveApproval = (approved: boolean) => {
    approvalResolver.current?.(approved);
    approvalResolver.current = null;
    setApproval(null);
  };

  const stop = () => {
    resolveApproval(false);
    abortController.current?.abort();
  };

  const send = async () => {
    const text = input.trim();
    if (!text || isLoading) return;

    setError(null);
    const nextMessages: ChatMessage[] = [...messages, { role: 'user', content: text }];
    setMessages(nextMessages);
    setInput('');
    setIsLoading(true);
    const controller = new AbortController();
    abortController.current = controller;

    try {
      if (!llm) {
        setMessages((prev) => [
          ...prev,
          {
            role: 'assistant',
            content:
              'No LLM is configured yet. Open Settings → LLM and add a provider, model and optional API key. Android keys stay in secure storage.',
          },
        ]);
        return;
      }

      const reply = await runAgentChat(llm, nextMessages, {
        signal: controller.signal,
        mcpServers: state.mcpServers,
        requestApproval,
        execPrivileged: async (command, options) => {
          const result = await privileges.exec('sh', ['-c', command], { signal: options?.signal });
          if (!result) return 'Command could not run on this device.';
          return `shell: ${result.shell}\nexit: ${result.exitCode}\ntimedOut: ${result.timedOut ?? false}\ncancelled: ${result.cancelled ?? false}\ntruncated: ${result.truncated ?? false}\n\n${result.stdout}${result.stderr}`;
        },
        runTermux: async (command, options) => {
          try {
            const result = await xposed.runInTermux(command, { signal: options?.signal });
            if (!result) return 'Command cancelled.';
            if (result.queued) return `Queued in Termux: ${command}`;
            const output = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
            const truncation = [
              result.stdoutTruncated ? '[stdout truncated]' : '',
              result.stderrTruncated ? '[stderr truncated]' : '',
            ].filter(Boolean).join(' ');
            return [`exit=${result.exitCode ?? 'unknown'}`, output, truncation].filter(Boolean).join('\n');
          } catch (error) {
            return error instanceof Error ? error.message : 'Termux execution failed.';
          }
        },
        checkToolchain: async (options) => {
          const statuses = await toolchain.verifyAll({ signal: options?.signal });
          return TOOLS.map(
            (tool) => `${tool.name}: ${statuses[tool.id] ?? 'unknown'}`,
          ).join('\n');
        },
        installTool: async (id, options) => {
          const tool = getTool(id);
          if (!tool) return `Unknown tool: ${id}`;
          return toolchain.install(tool, { signal: options?.signal });
        },
        xposedStatus: async () => {
          const current = await xposed.refresh();
          if (!current) return 'Could not read Xposed/device state.';
          const frameworks = current.frameworks
            .map((fw) => `${fw.label} (${fw.package} ${fw.versionName})`)
            .join(', ') || 'none detected';
          const loaded = current.state?.loaded ? 'loaded' : 'not loaded in this process';
          const hooks = current.state?.hooks?.join(', ') || 'none';
          return `Frameworks: ${frameworks}\nModule: ${loaded}\nHooks: ${hooks}`;
        },
        toggleHook: async (hook) => {
          const ok = await xposed.toggle(hook as keyof typeof xposed.config);
          return ok
            ? `Hook ${hook} toggled. Force-stop and reopen the app to reload it.`
            : 'Could not save the hook configuration.';
        },
        fridaControl: async (action, options) => {
          const run = async (script: string) => {
            const result = await privileges.exec('sh', ['-c', script], { signal: options?.signal });
            if (!result) return 'Command could not run on this device.';
            return `exit=${result.exitCode} cancelled=${result.cancelled ?? false}\n${result.stdout}${result.stderr}`.trim();
          };
          if (action === 'start') {
            return run('nohup /data/local/tmp/frida-server >/dev/null 2>&1 & sleep 1; netstat -tln 2>/dev/null | grep 27042 || echo "frida-server not listening"');
          }
          if (action === 'stop') return run('pkill -f frida-server || true');
          return run('netstat -tln 2>/dev/null | grep 27042 || echo "frida-server not running"');
        },
        analyzeSo: async (soPath, options) => {
          const result = await privileges.exec('sh', ['-c', buildSoScript(soPath)], { signal: options?.signal });
          if (!result) return 'No se pudo analizar la librería en este dispositivo.';
          const parsed = parseSoOutput(result.stdout + result.stderr);
          return [
            '== ELF Info ==',
            parsed.info,
            '== Exports ==',
            parsed.exports,
            '== Imports ==',
            parsed.imports,
            '== JNI ==',
            parsed.jni,
            '== Strings ==',
            parsed.strings,
          ].join('\n');
        },
        generateMod: async (spec, files) => agentState.generateMod(spec, files),
        generateFridaHook: async (target, script) => agentState.generateFridaHook(target, script),
      }, { skills: state.skills, signal: controller.signal });
      setMessages((prev) => [...prev, { role: 'assistant', content: reply }]);
    } catch (err) {
      setError(err instanceof DOMException && err.name === 'AbortError' ? 'Stopped.' : err instanceof Error ? err.message : 'Request failed');
    } finally {
      setIsLoading(false);
      abortController.current = null;
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between gap-3">
        <div>
          <h3 className="font-medium">AI Reverse — agentic</h3>
          <p className="text-sm text-muted-foreground">
            The LLM can execute privileged commands, Termux tools, verify/install the
            toolchain, toggle Xposed hooks, control Frida, and turn a finding into a module
            project or a Frida script. Generating a mod or a hook asks for your approval first.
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
                Ask for a reverse-engineering task. The agent runs real tools on the device:
                <span className="font-mono"> exec_privileged</span>,{' '}
                <span className="font-mono">run_termux</span>,{' '}
                <span className="font-mono">check_toolchain</span>,{' '}
                <span className="font-mono">install_tool</span>,{' '}
                <span className="font-mono">toggle_hook</span>,{' '}
                <span className="font-mono">frida_control</span>,{' '}
                <span className="font-mono">generate_xposed_module</span>,{' '}
                <span className="font-mono">generate_frida_hook</span>.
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
            placeholder="Analyze this package, check the toolchain, start frida-server…"
            className="min-h-10 flex-1"
            aria-label="AI Reverse message"
          />
          {isLoading ? (
            <Button variant="outline" onClick={stop} title="Stop waiting. Native HTTP or Termux work already started may continue.">
              <Square className="size-4" /> Stop
            </Button>
          ) : (
            <Button onClick={() => void send()} disabled={!input.trim()}>
              Send
            </Button>
          )}
        </div>
      </Card>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Generated mods &amp; Frida scripts</CardTitle>
          <CardDescription>
            The agent writes real artifacts here: a complete Xposed module project or a runnable
            Frida script. Export the files and build the module with its own gradle project — nothing
            is compiled or loaded from this screen.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {state.mods.length === 0 && state.fridaScripts.length === 0 ? (
            <p className="text-xs text-muted-foreground">
              Nothing generated yet. Ask the agent for something like “hook the login method of
              com.example.app” and it will produce the module project.
            </p>
          ) : (
            <>
              {state.mods.map((mod) => (
                <div key={mod.id} className="rounded-md border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs font-medium">{mod.name}</p>
                      <p className="text-xs text-muted-foreground">
                        {mod.packageId}.{mod.entryClass} · {mod.api === 'api102' ? 'libxposed API 102' : 'legacy API 82'} ·{' '}
                        {mod.hooks.length} hooks · {mod.files.length} files
                      </p>
                    </div>
                    <Button
                      variant="ghost"
                      size="sm"
                      onClick={() => agentState.removeMod(mod.id)}
                      aria-label={`Delete ${mod.name}`}
                    >
                      <Trash2 className="size-4" />
                    </Button>
                  </div>
                  <div className="mt-2 flex flex-wrap gap-1">
                    {mod.files.map((file) => (
                      <Button
                        key={file.path}
                        variant="outline"
                        size="sm"
                        onClick={() => void downloadTextFile(file.path.split('/').pop() ?? 'file.txt', file.content)}
                        title={file.path}
                      >
                        <Download className="size-3" /> {file.path.split('/').pop()}
                      </Button>
                    ))}
                  </div>
                </div>
              ))}
              {state.fridaScripts.map((entry) => (
                <div key={entry.id} className="rounded-md border p-3">
                  <div className="flex items-start justify-between gap-2">
                    <div>
                      <p className="font-mono text-xs font-medium">{entry.target}</p>
                      <p className="text-xs text-muted-foreground">{entry.script.length} characters</p>
                    </div>
                    <div className="flex gap-1">
                      <Button
                        variant="outline"
                        size="sm"
                        onClick={() =>
                          void downloadTextFile(`${entry.target.replace(/[^a-zA-Z0-9._-]/g, '_')}.js`, entry.script)
                        }
                      >
                        <Download className="size-3" /> .js
                      </Button>
                      <Button
                        variant="ghost"
                        size="sm"
                        onClick={() => agentState.removeFridaScript(entry.id)}
                        aria-label={`Delete script for ${entry.target}`}
                      >
                        <Trash2 className="size-4" />
                      </Button>
                    </div>
                  </div>
                </div>
              ))}
            </>
          )}
        </CardContent>
      </Card>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Request failed</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}
      <AlertDialog open={active && approval !== null && approval.sessionKey === sessionKey} onOpenChange={(open) => !open && resolveApproval(false)}>
        <AlertDialogContent>
          <AlertDialogHeader>
            <AlertDialogTitle>Allow this agent action?</AlertDialogTitle>
            <AlertDialogDescription>
              The model requested a privileged or state-changing tool. Review the exact
              arguments before allowing it.
            </AlertDialogDescription>
          </AlertDialogHeader>
          <div className="space-y-2">
            <Badge variant="outline">{approval?.name}</Badge>
            <pre className="max-h-56 overflow-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap">
              {approval ? JSON.stringify(approval.args, null, 2) : ''}
            </pre>
          </div>
          <AlertDialogFooter>
            <AlertDialogCancel onClick={() => resolveApproval(false)}>Deny</AlertDialogCancel>
            <AlertDialogAction onClick={() => resolveApproval(true)}>Allow once</AlertDialogAction>
          </AlertDialogFooter>
        </AlertDialogContent>
      </AlertDialog>
    </div>
  );
}

function XposedProject() {
  const xposed = useXposed();
  const files = [
    'plugins/capacitor-xposed/android/src/main/assets/xposed_init',
    'plugins/capacitor-xposed/.../MainHook.java',
    'plugins/capacitor-xposed/.../XposedStatusPlugin.java',
    'android/app/src/main/AndroidManifest.xml (xposedmodule meta-data)',
  ];
  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Xposed module (LSPosed / Vector)</h3>
        <Badge variant={xposed.state?.loaded ? 'default' : 'outline'}>
          {xposed.state?.loaded ? 'loaded' : 'not loaded'}
        </Badge>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Module entry points</CardTitle>
          <CardDescription>
            The module always hooks DaHooker itself. Add packages under hookTargets and scope them in
            LSPosed/Vector to apply the same hooks inside those apps too.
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
      <div className="grid gap-3 sm:grid-cols-2">
        <Card className="gap-2">
          <CardHeader className="gap-1.5">
            <CardTitle className="text-sm">Detected frameworks</CardTitle>
            <CardDescription className="text-xs">
              {xposed.frameworks.length === 0
                ? 'None detected on this device.'
                : xposed.frameworks.map((fw) => `${fw.label} ${fw.versionName}`).join(' · ')}
            </CardDescription>
          </CardHeader>
          <CardContent className="flex flex-wrap gap-2">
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
          </CardContent>
        </Card>
        <Card className="gap-2">
          <CardHeader className="gap-1.5">
            <CardTitle className="text-sm">Module state</CardTitle>
            <CardDescription className="text-xs">
              {xposed.state?.loaded
                ? `Hooks applied: ${xposed.state.hooks.join(', ') || 'none'}`
                : 'The module has not run in this process yet.'}
            </CardDescription>
          </CardHeader>
        </Card>
      </div>
    </div>
  );
}

function FridaProject() {
  const privileges = usePrivileges();
  const [output, setOutput] = useState<string>('');
  const [busy, setBusy] = useState(false);

  const frida = async (action: 'start' | 'stop' | 'status') => {
    if (!privileges.isNative || busy) return;
    setBusy(true);
    try {
      if (action === 'start') {
        const result = await privileges.exec('sh', [
          '-c',
          'nohup /data/local/tmp/frida-server >/dev/null 2>&1 & sleep 1; netstat -tln 2>/dev/null | grep 27042 || echo "frida-server not listening"',
        ]);
        setOutput(result ? (result.stdout || result.stderr || 'start requested') : 'Could not execute Frida command. Root/Shizuku is required.');
        return;
      }
      if (action === 'stop') {
        const result = await privileges.exec('sh', ['-c', 'pkill -f frida-server || true']);
        setOutput(result ? (result.stdout || 'stop requested') : 'Could not execute Frida command. Root/Shizuku is required.');
        return;
      }
      const result = await privileges.exec('sh', [
        '-c',
        'netstat -tln 2>/dev/null | grep 27042 || echo "frida-server not running"',
      ]);
      setOutput(result ? (result.stdout || result.stderr || 'status unavailable') : 'Could not execute Frida command. Root/Shizuku is required.');
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <h3 className="font-medium">Frida server control</h3>
        <Badge variant="outline">port 27042</Badge>
      </div>
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">On-device frida-server</CardTitle>
          <CardDescription>
            Start/stop the server with root or Shizuku. Install it first from Home →
            Device toolkit if missing.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => void frida('start')} disabled={!privileges.isNative || busy}>
              Start
            </Button>
            <Button variant="outline" size="sm" onClick={() => void frida('stop')} disabled={!privileges.isNative || busy}>
              Stop
            </Button>
            <Button variant="outline" size="sm" onClick={() => void frida('status')} disabled={!privileges.isNative || busy}>
              Status
            </Button>
          </div>
          {output && (
            <pre className="max-h-56 overflow-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap">
              {output}
            </pre>
          )}
        </CardContent>
      </Card>
      <Alert>
        <AlertTitle>Scripts</AlertTitle>
        <AlertDescription>
          Script management and hook bundles run through Termux (apktool/jadx) and the
          privileged shell. Use AI Reverse to drive them end-to-end.
        </AlertDescription>
      </Alert>
    </div>
  );
}

function SoAnalysisPanel() {
  const privileges = usePrivileges();
  const [path, setPath] = useState('/data/local/tmp/target.so');
  const [result, setResult] = useState<SoAnalysis | null>(null);
  const [section, setSection] = useState('info');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const analyze = async () => {
    if (!path.trim() || busy) return;
    setBusy(true);
    setError(null);
    try {
      const output = await privileges.exec('sh', ['-c', buildSoScript(path.trim())]);
      if (!output) {
        setError('Could not run the analysis. Root/Shizuku and Termux binutils are required.');
        return;
      }
      setResult(parseSoOutput(output.stdout + output.stderr));
      setSection('info');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Analysis failed');
    } finally {
      setBusy(false);
    }
  };

  const sections: Array<{ key: keyof SoAnalysis; label: string }> = [
    { key: 'info', label: 'ELF Info' },
    { key: 'sections', label: 'Sections' },
    { key: 'exports', label: 'Exports' },
    { key: 'imports', label: 'Imports' },
    { key: 'jni', label: 'JNI' },
    { key: 'strings', label: 'Strings' },
  ];

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-medium">SO Analysis</h3>
          <p className="text-sm text-muted-foreground">
            ELF header, sections, exports, imports, JNI symbols and strings from a library
            on the device (readelf/objdump/strings from Termux).
          </p>
        </div>
        <Badge variant="outline">.so</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Library</CardTitle>
          <CardDescription>
            Absolute library path, for example{' '}
            <span className="font-mono">/data/app/.../lib/arm64/libfoo.so</span>.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={path}
            onChange={(event) => setPath(event.target.value)}
            className="font-mono text-xs"
            placeholder="/data/app/.../lib/arm64/libfoo.so"
            aria-label="Shared library path"
          />
          <Button
            onClick={() => void analyze()}
            disabled={busy || !path.trim() || !privileges.isNative}
            className="shrink-0"
          >
            {busy ? 'Analyzing…' : 'Analyze'}
          </Button>
        </CardContent>
      </Card>

      {error && (
        <Alert variant="destructive">
          <AlertTitle>Error</AlertTitle>
          <AlertDescription>{error}</AlertDescription>
        </Alert>
      )}

      {result && (
        <Card>
          <CardHeader className="pb-0">
            <Tabs value={section} onValueChange={setSection}>
              <TabsList className="w-full justify-start overflow-x-auto">
                {sections.map((item) => (
                  <TabsTrigger key={item.key} value={item.key} className="text-xs">
                    {item.label}
                  </TabsTrigger>
                ))}
              </TabsList>
            </Tabs>
          </CardHeader>
          <CardContent className="pt-3">
            <pre className="max-h-[32rem] overflow-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap">
              {result[section as keyof SoAnalysis] || 'No data.'}
            </pre>
          </CardContent>
        </Card>
      )}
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
            Shared hook modules published by the community. Clone modules into your Frida
            project.
          </CardDescription>
        </CardHeader>
        <CardContent>
          <p className="text-sm text-muted-foreground">
            The module repository is a placeholder in this build. Connect an MCP server in
            Settings → MCP to browse external module registries, or ask AI Reverse to
            discover modules.
          </p>
        </CardContent>
      </Card>
    </div>
  );
}

export function Project() {
  const [searchParams, setSearchParams] = useSearchParams();
  const location = useLocation();
  const requestedTab = searchParams.get('tab') ?? 'quick';
  const tab = TABS.some((item) => item.value === requestedTab) ? requestedTab : 'quick';

  return (
    <div className="min-h-screen bg-background">
      <AppHeader />
      <main id="main-content" tabIndex={-1} className="container py-8">
      <div className="mb-6">
        <h1 className="text-2xl font-bold">Project</h1>
        <p className="text-sm text-muted-foreground">
          Quick functions, AI Reverse, Xposed and Frida workspaces, and the community
          repository.
        </p>
      </div>
      {requestedTab !== tab && (
        <Alert variant="destructive" className="mb-4">
          <AlertTitle>Unknown project tab</AlertTitle>
          <AlertDescription>Showing Quick Functions instead.</AlertDescription>
        </Alert>
      )}
      <Tabs value={tab} onValueChange={(value) => setSearchParams({ tab: value })}>
        <TabsList className="w-full justify-start overflow-x-auto">
          {TABS.map((item) => (
            <TabsTrigger key={item.value} value={item.value} className="gap-1.5">
              {item.value === 'quick' && <Zap className="size-4" />}
              {item.value === 'ai' && <Bot className="size-4" />}
              {item.value === 'xposed' && <Terminal className="size-4" />}
              {item.value === 'frida' && <Wrench className="size-4" />}
              {item.value === 'so' && <FileJson className="size-4" />}
              {item.label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="quick" forceMount className="mt-4 data-[state=inactive]:hidden">
          <QuickFunctions active={tab === 'quick'} />
        </TabsContent>
        <TabsContent value="ai" forceMount className="mt-4 data-[state=inactive]:hidden">
          <AiReverse active={tab === 'ai'} sessionKey={location.key} />
        </TabsContent>
        <TabsContent value="xposed" forceMount className="mt-4 data-[state=inactive]:hidden">
          <XposedProject />
        </TabsContent>
        <TabsContent value="frida" forceMount className="mt-4 data-[state=inactive]:hidden">
          <FridaProject />
        </TabsContent>
        <TabsContent value="so" forceMount className="mt-4 data-[state=inactive]:hidden">
          <SoAnalysisPanel />
        </TabsContent>
        <TabsContent value="repository" forceMount className="mt-4 data-[state=inactive]:hidden">
          <Repository />
        </TabsContent>
        <TabsContent value="invalid" className="mt-4">
          <Alert variant="destructive">
            <AlertTitle>Unknown project tab</AlertTitle>
            <AlertDescription>Choose one of the available project workspaces.</AlertDescription>
          </Alert>
        </TabsContent>
      </Tabs>
      </main>
    </div>
  );
}

export default Project;
