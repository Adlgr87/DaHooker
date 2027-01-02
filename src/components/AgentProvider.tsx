import type { ReactNode } from 'react';

import { useSecureLocalStorage } from '@/hooks/useSecureLocalStorage';
import { AgentContext, type AgentContextValue } from '@/contexts/AgentContext';
import type { AgentState, GeneratedFridaScript, GeneratedMod } from '@/lib/agentTypes';
import { createAgentId } from '@/lib/agentTypes';
import { pascalCase } from '@/lib/modGenerator';

const STORAGE_KEY = 'jsxpox:agent';

const defaultState: AgentState = {
  llm: null,
  skills: [],
  mcpServers: [],
  mods: [],
  fridaScripts: [],
};

export function AgentProvider({ children }: { children: ReactNode }) {
  // Native builds keep the complete agent state (including the LLM API key)
  // in Keystore-backed secure storage. Web builds keep the localStorage
  // fallback and migrate the legacy plaintext value on first native read.
  const [stored, setState, ready] = useSecureLocalStorage<AgentState>(STORAGE_KEY, defaultState);
  if (!ready) {
    return (
      <div role="status" aria-live="polite" className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Loading secure agent state…
      </div>
    );
  }

  // State written by older builds has no mods/fridaScripts key yet.
  const state: AgentState = {
    ...stored,
    skills: stored.skills ?? [],
    mcpServers: stored.mcpServers ?? [],
    mods: stored.mods ?? [],
    fridaScripts: stored.fridaScripts ?? [],
  };

  const value: AgentContextValue = {
    state,
    ready,
    setLLM: (llm) => setState((prev) => ({ ...prev, llm })),
    addSkill: (skill) => setState((prev) => ({ ...prev, skills: [...prev.skills, skill] })),
    removeSkill: (id) =>
      setState((prev) => ({
        ...prev,
        skills: prev.skills.filter((skill) => skill.id !== id),
      })),
    addMcpServer: (server) =>
      setState((prev) => ({ ...prev, mcpServers: [...prev.mcpServers, server] })),
    removeMcpServer: (id) =>
      setState((prev) => ({
        ...prev,
        mcpServers: prev.mcpServers.filter((server) => server.id !== id),
      })),
    addMod: (mod) => setState((prev) => ({ ...prev, mods: [...(prev.mods ?? []), mod] })),
    removeMod: (id) =>
      setState((prev) => ({
        ...prev,
        mods: (prev.mods ?? []).filter((mod) => mod.id !== id),
      })),
    addFridaScript: (script) =>
      setState((prev) => ({ ...prev, fridaScripts: [...(prev.fridaScripts ?? []), script] })),
    removeFridaScript: (id) =>
      setState((prev) => ({
        ...prev,
        fridaScripts: (prev.fridaScripts ?? []).filter((entry) => entry.id !== id),
      })),
    generateMod: async (spec, files) => {
      const entryClass = spec.entryClass?.trim() || `${pascalCase(spec.name)}Hook`;
      const mod: GeneratedMod = {
        id: createAgentId('mod'),
        name: spec.name.trim(),
        packageId: spec.packageId.trim(),
        api: spec.api,
        entryClass,
        targetPackage: spec.targetPackage,
        summary: spec.summary.trim(),
        hooks: spec.hooks.map((hook) => ({ ...hook, action: hook.action ?? 'before' })),
        files,
        createdAt: Date.now(),
      };
      setState((prev) => ({ ...prev, mods: [...(prev.mods ?? []), mod] }));
      return `Module ${mod.name} generated: ${mod.files.length} files under ${mod.packageId}.${mod.entryClass} (${mod.api}). Export the files to build it.`;
    },
    generateFridaHook: async (target, script) => {
      const entry: GeneratedFridaScript = {
        id: createAgentId('frida'),
        target,
        script,
        createdAt: Date.now(),
      };
      setState((prev) => ({ ...prev, fridaScripts: [...(prev.fridaScripts ?? []), entry] }));
      return `Frida hook stored for ${target}: ${script.length} characters.`;
    },
  };

  return <AgentContext.Provider value={value}>{children}</AgentContext.Provider>;
}
