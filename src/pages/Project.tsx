import { useSearchParams } from 'react-router-dom';
import { useCallback, useState } from 'react';

import { useAgentState } from '@/components/AgentProvider';
import { usePrivileges } from '@/hooks/usePrivileges';
import { useToolchain } from '@/hooks/useToolchain';
import { useXposed } from '@/hooks/useXposed';
import { runAgentChat, type ChatMessage } from '@/lib/agentTools';
import { getTool, TOOLS } from '@/lib/toolchain';
import { buildSoScript, parseSoOutput, type SoAnalysis } from '@/lib/soAnalysis';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
import { Input } from '@/components/ui/input';
import { Skeleton } from '@/components/ui/skeleton';
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs';
import { Textarea } from '@/components/ui/textarea';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Bot, FileJson, Terminal, Wrench, Zap } from 'lucide-react';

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
  { key: 'injectTip', description: 'Show an injection tip overlay when a target app starts.' },
  { key: 'removeScreenshotDetection', description: 'Disable screenshot/capture detection (strip FLAG_SECURE).' },
  { key: 'removeDialogs', description: 'Auto-dismiss system dialogs triggered by the target app.' },
  { key: 'removeCaptureDetection', description: 'Bypass screen-capture and record detection.' },
  { key: 'modifiedVersion', description: 'Spoof the reported app version to the target.' },
  { key: 'hideXposed', description: 'Hide Xposed/LSPosed/Vector/Magisk traces from the target app.' },
  { key: 'hideRoot', description: 'Hide root indicators (su, Magisk, busybox) from the target.' },
  { key: 'hideApps', description: 'Hide selected apps from the target app package list.' },
  { key: 'algorithmicTracking', description: 'Neutralize algorithmic tracking and telemetry calls.' },
];

function TargetPicker({
  label,
  description,
  selected,
  onChange,
}: {
  label: string;
  description: string;
  selected: string[];
  onChange: (next: string[]) => void;
}) {
  const privileges = usePrivileges();
  const [packages, setPackages] = useState<string[]>([]);
  const [loading, setLoading] = useState(false);

  const load = useCallback(async () => {
    setLoading(true);
    const result = await privileges.exec('sh', [
      '-c',
      'pm list packages -3 2>/dev/null | sed "s/package://" | sort',
    ]);
    if (result?.stdout) {
      setPackages(result.stdout.split('\n').map((line) => line.trim()).filter(Boolean));
    }
    setLoading(false);
  }, [privileges]);

  useEffect(() => {
    void load();
  }, [load]);

  const toggle = (pkg: string) => {
    onChange(selected.includes(pkg)
      ? selected.filter((item) => item !== pkg)
      : [...selected, pkg]);
  };

  return (
    <div className="space-y-2">
      <div className="flex items-center justify-between">
        <div>
          <CardTitle className="text-sm">{label}</CardTitle>
          <CardDescription className="text-xs">{description}</CardDescription>
        </div>
        <Button variant="ghost" size="sm" onClick={() => void load()} disabled={loading}>
          {loading ? 'Cargando…' : 'Recargar'}
        </Button>
      </div>
      <div className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2">
        {packages.length === 0 && (
          <p className="text-xs text-muted-foreground">
            {loading ? 'Listando apps…' : 'Sin apps. Requiere root/Shizuku.'}
          </p>
        )}
        {packages.map((pkg) => (
          <label key={pkg} className="flex items-center gap-2 text-xs">
            <input
              type="checkbox"
              checked={selected.includes(pkg)}
              onChange={() => toggle(pkg)}
            />
            <span className="font-mono">{pkg}</span>
          </label>
        ))}
      </div>
      <p className="text-xs text-muted-foreground">
        {selected.length} seleccionada(s). Además, añade los paquetes al scope del módulo
        en LSPosed/Vector.
      </p>
    </div>
  );
}

function QuickFunctions() {
  const xposed = useXposed();
  const [version, setVersion] = useState('');

  const versionValid = /^\d+(\.\d+)*$/.test(version);

  return (
    <div className="space-y-4">
      <div className="flex items-center justify-between">
        <div>
          <h3 className="font-medium">Quick Functions</h3>
          <p className="text-sm text-muted-foreground">
            Toggle real hooks. They are written to the module config and applied the next
            time LSPosed/Vector loads this app.
          </p>
        </div>
        <Badge variant={xposed.state?.loaded ? 'default' : 'secondary'}>
          {xposed.state?.loaded ? 'Module loaded' : 'Module not loaded'}
        </Badge>
      </div>
      <div className="grid grid-cols-1 gap-3 sm:grid-cols-2">
        {quickFunctions.map((fn) => {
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
      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Objetivos y funciones avanzadas</CardTitle>
          <CardDescription>
            Los hooks actúan sobre esta app y sobre los paquetes objetivo. Sin root, la
            configuración compartida no se puede escribir y los objetivos no recibirán los
            hooks.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          <TargetPicker
            label="Paquetes objetivo (targets)"
            description="Procesos adicionales donde se aplican los hooks."
            selected={xposed.config.targets ?? []}
            onChange={(next) => void xposed.setTargets(next)}
          />
          <TargetPicker
            label="Ocultar apps (hideApps)"
            description="Paquetes que el proceso objetivo no verá en PackageManager."
            selected={xposed.config.hideApps ?? []}
            onChange={(next) => void xposed.setHideApps(next)}
          />
          <div className="space-y-2">
            <CardTitle className="text-sm">Versión modificada (modifiedVersion)</CardTitle>
            <CardDescription className="text-xs">
              Spoof del versionName reportado por PackageManager.
            </CardDescription>
            <div className="flex flex-col gap-2 sm:flex-row">
              <Input
                value={version}
                onChange={(event) => setVersion(event.target.value)}
                placeholder="1.2.3"
                className="font-mono text-xs"
              />
              <Button
                variant="outline"
                disabled={!versionValid || xposed.busy}
                onClick={() => void xposed.setModifiedVersion(version)}
              >
                Aplicar
              </Button>
            </div>
            {version && !versionValid && (
              <p className="text-xs text-destructive">Formato inválido: 1, 1.2, 1.2.3…</p>
            )}
            {xposed.config.modifiedVersion && (
              <p className="text-xs text-muted-foreground">
                Actual: <span className="font-mono">{xposed.config.modifiedVersion}</span>
              </p>
            )}
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <Button
              variant="ghost"
              size="sm"
              onClick={() => void xposed.openApp('com.android.settings')}
            >
              Probar en Ajustes
            </Button>
            {xposed.config.injectTip && (
              <Button
                variant="outline"
                size="sm"
                onClick={() => void xposed.openOverlaySettings()}
              >
                Permitir overlay
              </Button>
            )}
            {!xposed.sharedConfig && xposed.isNative && (
              <Badge variant="secondary">Sin root: objetivos no aplican</Badge>
            )}
          </div>
        </CardContent>
      </Card>

      <Alert>
        <AlertTitle>Aplicar hooks</AlertTitle>
        <AlertDescription>
          Tras cambiar la configuración, fuerza el cierre y reapertura de la app (o reinicia
          si el scope incluye el system framework) para que LSPosed/Vector recargue el
          módulo.
        </AlertDescription>
      </Alert>
    </div>
  );
}

function AiReverse() {
  const { state } = useAgentState();
  const llm = state.llm;
  const privileges = usePrivileges();
  const xposed = useXposed();
  const toolchain = useToolchain();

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

      const reply = await runAgentChat(llm, nextMessages, {
        execPrivileged: async (command) => {
          const result = await privileges.exec('sh', ['-c', command]);
          if (!result) return 'Command could not run on this device.';
          return `shell: ${result.shell}\nexit: ${result.exitCode}\n\n${result.stdout}${result.stderr}`;
        },
        runTermux: async (command) => {
          const ok = await xposed.runInTermux(command);
          return ok
            ? `Queued in Termux: ${command}`
            : 'Termux unavailable. Install Termux + Termux:Tasker from F-Droid.';
        },
        checkToolchain: async () => {
          await toolchain.verifyAll();
          const lines = TOOLS.map(
            (tool) => `${tool.name}: ${toolchain.statuses[tool.id] ?? 'unknown'}`,
          );
          return lines.join('\n');
        },
        installTool: async (id) => {
          const tool = getTool(id);
          if (!tool) return `Unknown tool: ${id}`;
          await toolchain.install(tool);
          return toolchain.output[tool.id] ?? 'Install command executed.';
        },
        xposedStatus: async () => {
          await xposed.refresh();
          const frameworks = xposed.frameworks
            .map((fw) => `${fw.label} (${fw.package} ${fw.versionName})`)
            .join(', ') || 'none detected';
          const loaded = xposed.state?.loaded ? 'loaded' : 'not loaded in this process';
          const hooks = xposed.state?.hooks?.join(', ') || 'none';
          return `Frameworks: ${frameworks}\nModule: ${loaded}\nHooks: ${hooks}`;
        },
        toggleHook: async (hook) => {
          const ok = await xposed.toggle(hook as keyof typeof xposed.config);
          return ok
            ? `Hook ${hook} toggled. Force-stop and reopen the app to reload it.`
            : 'Could not save the hook configuration.';
        },
        fridaControl: async (action) => {
          if (action === 'start') {
            const result = await privileges.exec('sh', [
              '-c',
              'nohup /data/local/tmp/frida-server >/dev/null 2>&1 & sleep 1; netstat -tln 2>/dev/null | grep 27042 || echo "frida-server not listening"',
            ]);
            return result?.stdout || result?.stderr || 'start requested';
          }
          if (action === 'stop') {
            const result = await privileges.exec('sh', ['-c', 'pkill -f frida-server || true']);
            return result?.stdout || 'stop requested';
          }
          const result = await privileges.exec('sh', [
            '-c',
            'netstat -tln 2>/dev/null | grep 27042 || echo "frida-server not running"',
          ]);
          return result?.stdout || 'status unavailable';
        },
        analyzeSo: async (soPath) => {
          const result = await privileges.exec('sh', ['-c', buildSoScript(soPath)]);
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
      });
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
          <h3 className="font-medium">AI Reverse — agentic</h3>
          <p className="text-sm text-muted-foreground">
            The LLM can execute privileged commands, Termux tools, verify/install the
            toolchain, toggle Xposed hooks and control Frida.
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
                <span className="font-mono">frida_control</span>.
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
            placeholder="Analiza este paquete, verifica la toolchain, arranca frida-server…"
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
            This app ships a real Xposed module. Add it to the LSPosed/Vector scope to load
            the hooks in this process.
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

  const frida = async (action: 'start' | 'stop' | 'status') => {
    if (action === 'start') {
      const result = await privileges.exec('sh', [
        '-c',
        'nohup /data/local/tmp/frida-server >/dev/null 2>&1 & sleep 1; netstat -tln 2>/dev/null | grep 27042 || echo "frida-server not listening"',
      ]);
      setOutput(result?.stdout || result?.stderr || 'start requested');
      return;
    }
    if (action === 'stop') {
      const result = await privileges.exec('sh', ['-c', 'pkill -f frida-server || true']);
      setOutput(result?.stdout || 'stop requested');
      return;
    }
    const result = await privileges.exec('sh', [
      '-c',
      'netstat -tln 2>/dev/null | grep 27042 || echo "frida-server not running"',
    ]);
    setOutput(result?.stdout || result?.stderr || 'status unavailable');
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
            Start/stop the server with root or Shizuku. Install it first from Settings →
            Device if missing.
          </CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" size="sm" onClick={() => void frida('start')}>
              Start
            </Button>
            <Button variant="outline" size="sm" onClick={() => void frida('stop')}>
              Stop
            </Button>
            <Button variant="outline" size="sm" onClick={() => void frida('status')}>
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
        setError('No se pudo ejecutar el análisis. Requiere root/Shizuku y binutils en Termux.');
        return;
      }
      setResult(parseSoOutput(output.stdout + output.stderr));
      setSection('info');
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Análisis fallido');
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
            ELF header, sections, exports, imports, JNI symbols y strings de una librería
            del dispositivo (readelf/objdump/strings de Termux).
          </p>
        </div>
        <Badge variant="outline">.so</Badge>
      </div>

      <Card>
        <CardHeader>
          <CardTitle className="text-sm">Archivo</CardTitle>
          <CardDescription>
            Ruta absoluta de la librería, por ejemplo{' '}
            <span className="font-mono">/data/app/.../lib/arm64/libfoo.so</span>.
          </CardDescription>
        </CardHeader>
        <CardContent className="flex flex-col gap-2 sm:flex-row">
          <Input
            value={path}
            onChange={(event) => setPath(event.target.value)}
            className="font-mono text-xs"
            placeholder="/data/app/.../lib/arm64/libfoo.so"
          />
          <Button
            onClick={() => void analyze()}
            disabled={busy || !path.trim() || !privileges.isNative}
            className="shrink-0"
          >
            {busy ? 'Analizando…' : 'Analizar'}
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
              {result[section as keyof SoAnalysis] || 'Sin datos.'}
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
              {item.value === 'so' && <FileJson className="size-4" />}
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
        <TabsContent value="so" className="mt-4">
          <SoAnalysisPanel />
        </TabsContent>
        <TabsContent value="repository" className="mt-4">
          <Repository />
        </TabsContent>
      </Tabs>
    </div>
  );
}

export default Project;
