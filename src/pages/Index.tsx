import { useSeoMeta } from '@unhead/react';
import { Link } from 'react-router-dom';

import { Badge } from '@/components/ui/badge';
import { Button } from '@/components/ui/button';
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card';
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

import { useAgentState } from '@/components/AgentProvider';

const statusCards = [
  {
    icon: Bot,
    name: 'AI',
    description: 'BYOK LLM assistant. Bring your own provider, key and model.',
  },
  {
    icon: Shield,
    name: 'Root',
    description: 'Root detection status for the current environment.',
  },
  {
    icon: Layers,
    name: 'Xposed',
    description: 'Xposed/LSPosed module status and hook framework.',
  },
  {
    icon: Bug,
    name: 'Frida',
    description: 'Frida instrumentation and Zygisk runtime status.',
  },
  {
    icon: Cpu,
    name: 'Zygisk module',
    description: 'Zygisk/Frida module deployment status.',
  },
];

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
    description: 'Hooks, visual editor and project code workspace.',
    tab: 'xposed',
  },
  {
    icon: Wrench,
    title: 'Frida Project',
    description: 'Script management, target switching and hook bundles.',
    tab: 'frida',
  },
  {
    icon: Box,
    title: 'Repository',
    description: 'Community modules and Frida hook repositories.',
    tab: 'repository',
  },
];

const Index = () => {
  useSeoMeta({
    title: 'JsxposedX Web — Free Xposed, Frida and AI Reverse toolkit',
    description:
      'A free, open-source web client for Xposed/LSPosed, Frida, Zygisk and AI-assisted reverse engineering. Bring your own LLM, add agent skills, and connect via MCP.',
  });

  const { state } = useAgentState();
  const llm = state.llm;

  return (
    <div className="min-h-screen bg-background">
      {/* Top navigation */}
      <header className="sticky top-0 z-40 border-b bg-background/80 backdrop-blur">
        <div className="container flex h-14 items-center justify-between gap-4">
          <Link to="/" className="flex items-center gap-2 font-semibold">
            <span className="flex size-8 items-center justify-center rounded-lg bg-primary text-primary-foreground">
              <Plug className="size-4" />
            </span>
            <span>
              JsxposedX <span className="text-muted-foreground">Web</span>
            </span>
          </Link>
          <nav className="flex items-center gap-1 text-sm">
            <Button asChild variant="ghost" size="sm">
              <Link to="/">Home</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link to="/projects">Project</Link>
            </Button>
            <Button asChild variant="ghost" size="sm">
              <Link to="/settings">Settings</Link>
            </Button>
            <Button asChild size="sm" className="ml-2">
              <Link to="/settings?tab=llm">
                <Sparkles className="size-4" />
                AI
              </Link>
            </Button>
          </nav>
        </div>
      </header>

      {/* Hero */}
      <section className="relative overflow-hidden border-b">
        <div className="absolute inset-0 bg-gradient-to-br from-primary/10 via-transparent to-primary/5" />
        <div className="container relative py-14">
          <div className="mx-auto max-w-3xl text-center">
            <Badge variant="secondary" className="mb-4">
              Free &amp; open source
            </Badge>
            <h1 className="text-4xl font-bold tracking-tight sm:text-5xl">
              JsxposedX <span className="text-primary">Web</span>
            </h1>
            <p className="mt-4 text-lg text-muted-foreground">
              A free, permissionless toolkit for Xposed/LSPosed, Frida and AI-assisted
              reverse engineering — with your own LLM, agent skills and MCP
              connections. No subscriptions, no lock-in.
            </p>
            <div className="mt-6 flex flex-wrap items-center justify-center gap-3">
              <Button asChild size="lg">
                <Link to="/projects">Open projects</Link>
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
        <div className="grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-5">
          {statusCards.map((card) => {
            const isAi = card.name === 'AI';
            return (
              <Card key={card.name} className="gap-3">
                <CardHeader className="gap-2">
                  <div className="flex items-center justify-between">
                    <span className="flex size-9 items-center justify-center rounded-lg bg-primary/10 text-primary">
                      <card.icon className="size-5" />
                    </span>
                    {isAi ? (
                      <Badge variant={llm ? 'default' : 'secondary'}>
                        {llm ? 'BYOK' : 'Not set'}
                      </Badge>
                    ) : (
                      <Badge variant="outline">Web build</Badge>
                    )}
                  </div>
                  <CardTitle className="text-base">{card.name}</CardTitle>
                  <CardDescription className="text-xs">
                    {isAi && llm
                      ? `${llm.provider} · ${llm.model}`
                      : card.description}
                  </CardDescription>
                </CardHeader>
              </Card>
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
              Connect OpenAI-compatible, Anthropic or any custom endpoint with your
              own API key. Nothing is sent anywhere except the provider you choose.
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
              <Plug className="size-4 text-primary" /> MCP, two ways
            </div>
            <p className="text-sm text-muted-foreground">
              Connect the app to your MCP servers (stdio, HTTP or SSE), and expose the
              app itself to remote agents with a URL and a JSON manifest.
            </p>
          </div>
        </div>
      </section>

      <footer className="border-t">
        <div className="container flex flex-col items-center justify-between gap-3 py-6 text-sm text-muted-foreground sm:flex-row">
          <span>JsxposedX Web — free and open source.</span>
          <span className="flex items-center gap-2">
            <Link to="/settings" className="inline-flex items-center gap-1 hover:text-foreground">
              <Settings className="size-3.5" /> Settings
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
