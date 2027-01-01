import { useEffect, useRef, useState } from 'react';
import { Link } from 'react-router-dom';
import { useSeoMeta } from '@unhead/react';
import {
  Bot,
  CheckCircle2,
  ExternalLink,
  RefreshCw,
  Shield,
  Terminal,
  Wrench,
  XCircle,
  Zap,
} from 'lucide-react';

import { useAgentState } from '@/hooks/useAgentState';
import { usePrivileges } from '@/hooks/usePrivileges';
import { useToolchain } from '@/hooks/useToolchain';
import { useXposed } from '@/hooks/useXposed';
import { TOOLS } from '@/lib/toolchain';

import { AppHeader } from '@/components/AppHeader';
import { Alert, AlertDescription, AlertTitle } from '@/components/ui/alert';
import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';

function StatusBadge({ ok, label }: { ok: boolean; label: string }) {
  return (
    <Badge variant={ok ? 'default' : 'secondary'} className="gap-1">
      {ok ? <CheckCircle2 className="size-3" /> : <XCircle className="size-3" />}
      {label}
    </Badge>
  );
}

export default function Setup() {
  useSeoMeta({
    title: 'Setup — DaHooker',
    description: 'Check root, Shizuku, Termux, Xposed, AI and reverse-engineering tools.',
  });

  const { state } = useAgentState();
  const privileges = usePrivileges();
  const xposed = useXposed();
  const toolchain = useToolchain();
  const [checking, setChecking] = useState(false);
  const [bridgeTesting, setBridgeTesting] = useState(false);
  const [bridgeResult, setBridgeResult] = useState<{ ok: boolean; text: string } | null>(null);
  const checksController = useRef<AbortController | null>(null);

  const runChecks = async () => {
    checksController.current?.abort();
    const controller = new AbortController();
    checksController.current = controller;
    setChecking(true);
    try {
      await Promise.all([
        privileges.refresh(),
        xposed.refresh(),
        toolchain.verifyAll({ signal: controller.signal }),
      ]);
    } finally {
      if (checksController.current === controller) setChecking(false);
    }
  };

  const testBridge = async () => {
    setBridgeTesting(true);
    setBridgeResult(null);
    try {
      const result = await xposed.runInTermux('echo connected-from-dahooker');
      if (!result) throw new Error('Could not reach Termux.');
      if (result.queued) {
        setBridgeResult({ ok: true, text: 'Command queued in Termux.' });
        return;
      }
      const output = [result.stdout, result.stderr].filter(Boolean).join('\n').trim();
      const truncation = [
        result.stdoutTruncated ? '[stdout truncated]' : '',
        result.stderrTruncated ? '[stderr truncated]' : '',
      ].filter(Boolean).join(' ');
      setBridgeResult({
        ok: (result.exitCode ?? -1) === 0,
        text: [`exit=${result.exitCode ?? 'unknown'}`, output, truncation].filter(Boolean).join('\n'),
      });
    } catch (error) {
      setBridgeResult({ ok: false, text: error instanceof Error ? error.message : 'Bridge test failed' });
    } finally {
      setBridgeTesting(false);
    }
  };

  useEffect(() => {
    const timer = window.setTimeout(() => void runChecks(), 0);
    return () => {
      window.clearTimeout(timer);
      checksController.current?.abort();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);

  const root = privileges.check?.root ?? false;
  const shizuku = privileges.check?.shizukuRunning ?? false;
  const shizukuGranted = privileges.check?.shizukuPermission === 'granted';
  const termux = xposed.frameworks.some((framework) => framework.package === 'com.termux');
  const moduleLoaded = xposed.state?.loaded ?? false;
  const installedTools = TOOLS.filter((tool) => toolchain.statuses[tool.id] === 'installed').length;

  return (
    <div className="min-h-screen bg-background">
      <AppHeader />

      <main id="main-content" tabIndex={-1} className="container space-y-6 py-8">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div>
            <Badge variant="secondary" className="mb-3">Device readiness</Badge>
            <h1 className="text-3xl font-bold tracking-tight">Setup</h1>
            <p className="mt-2 max-w-2xl text-sm text-muted-foreground">
              Verify the capabilities available on this device. Root and Shizuku are optional:
              DaHooker degrades to an unprivileged shell when neither is available.
            </p>
          </div>
          <Button onClick={() => void runChecks()} disabled={checking || !privileges.isNative}>
            <RefreshCw className={`size-4 ${checking ? 'animate-spin' : ''}`} />
            {checking ? 'Checking…' : 'Re-check all'}
          </Button>
        </div>

        {!privileges.isNative && (
          <Alert variant="destructive">
            <AlertTitle>Web build</AlertTitle>
            <AlertDescription>
              Root, Shizuku, Termux, Xposed and toolchain actions require the Android APK.
            </AlertDescription>
          </Alert>
        )}

        <Alert>
          <Shield className="size-4" />
          <AlertTitle>Authorized testing only</AlertTitle>
          <AlertDescription>
            Use DaHooker only on devices and apps you own or have explicit permission to test.
            Privileged agent tools ask for confirmation before each state-changing action.
          </AlertDescription>
        </Alert>

        <section className="grid gap-4 md:grid-cols-2 lg:grid-cols-3">
          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <Shield className="size-5 text-primary" />
                <StatusBadge ok={root} label={root ? 'Ready' : 'Not detected'} />
              </div>
              <CardTitle>Root</CardTitle>
              <CardDescription>
                Verified with the device's supported <code>su</code> syntax. Root is preferred for system-level tools.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button variant="outline" size="sm" disabled={!privileges.isNative} onClick={() => void privileges.refresh()}>
                Re-check root
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <Zap className="size-5 text-primary" />
                <StatusBadge ok={shizuku && shizukuGranted} label={!shizuku ? 'Offline' : shizukuGranted ? 'Granted' : 'Permission needed'} />
              </div>
              <CardTitle>Shizuku</CardTitle>
              <CardDescription>
                Privileged execution without full root. Start Shizuku using wireless debugging or root.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={!privileges.isNative} onClick={() => void privileges.requestShizukuPermission()}>
                Grant permission
              </Button>
              <Button variant="ghost" size="sm" disabled={!privileges.isNative} onClick={() => void privileges.openShizukuApp()}>
                Open Shizuku <ExternalLink className="size-3" />
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <Terminal className="size-5 text-primary" />
                <StatusBadge ok={termux} label={termux ? 'Installed' : 'Missing'} />
              </div>
              <CardTitle>Termux</CardTitle>
              <CardDescription>
                Linux environment for apktool, jadx, rizin, Frida clients and binutils.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={!xposed.isNative} onClick={() => void xposed.openApp('com.termux')}>
                Open Termux
              </Button>
              <Button variant="ghost" size="sm" disabled={!xposed.isNative || bridgeTesting} onClick={() => void testBridge()}>
                {bridgeTesting ? 'Testing…' : 'Test bridge'}
              </Button>
              {bridgeResult && (
                <Alert variant={bridgeResult.ok ? 'default' : 'destructive'} role="status" aria-live="polite">
                  <AlertTitle>{bridgeResult.ok ? 'Bridge OK' : 'Bridge failed'}</AlertTitle>
                  <AlertDescription className="whitespace-pre-wrap break-words">{bridgeResult.text}</AlertDescription>
                </Alert>
              )}
            </CardContent>
            {termuxMessage && (
              <CardContent>
                <pre className="overflow-auto rounded-md bg-muted p-3 font-mono text-xs whitespace-pre-wrap">{termuxMessage}</pre>
              </CardContent>
            )}
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <Wrench className="size-5 text-primary" />
                <StatusBadge ok={moduleLoaded} label={moduleLoaded ? 'Loaded' : 'Not loaded'} />
              </div>
              <CardTitle>Xposed module</CardTitle>
              <CardDescription>
                Enable DaHooker in LSPosed/Vector to load the self-process hook lab.
                This build does not inject third-party apps.
              </CardDescription>
            </CardHeader>
            <CardContent className="flex flex-wrap gap-2">
              <Button variant="outline" size="sm" disabled={!xposed.isNative} onClick={() => void xposed.refresh()}>
                Re-scan
              </Button>
              <Button variant="ghost" size="sm" disabled={!xposed.isNative} onClick={() => void xposed.openApp('org.lsposed.manager')}>
                Open LSPosed
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <Bot className="size-5 text-primary" />
                <StatusBadge ok={state.llm !== null} label={state.llm ? 'Configured' : 'Not set'} />
              </div>
              <CardTitle>AI provider</CardTitle>
              <CardDescription>
                {state.llm ? `${state.llm.provider} · ${state.llm.model}` : 'Bring an API key or connect a local OpenAI-compatible server.'}
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline" size="sm">
                <Link to="/settings?tab=llm">Configure AI</Link>
              </Button>
            </CardContent>
          </Card>

          <Card>
            <CardHeader>
              <div className="flex items-center justify-between">
                <Wrench className="size-5 text-primary" />
                <StatusBadge ok={installedTools > 0} label={`${installedTools}/${TOOLS.length} tools`} />
              </div>
              <CardTitle>Toolchain</CardTitle>
              <CardDescription>
                Installed tools are verified on-device. Missing tools can be installed from Home → Device toolkit.
              </CardDescription>
            </CardHeader>
            <CardContent>
              <Button asChild variant="outline" size="sm">
                <Link to="/#toolkit">Open toolkit</Link>
              </Button>
            </CardContent>
          </Card>
        </section>
      </main>
    </div>
  );
}
