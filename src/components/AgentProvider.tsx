import type { ReactNode } from 'react';

import { useSecureLocalStorage } from '@/hooks/useSecureLocalStorage';
import { AgentContext, type AgentContextValue } from '@/contexts/AgentContext';
import type { AgentState } from '@/lib/agentTypes';

const STORAGE_KEY = 'jsxpox:agent';

const defaultState: AgentState = {
  llm: null,
  skills: [],
  mcpServers: [],
};

export function AgentProvider({ children }: { children: ReactNode }) {
  // Native builds keep the complete agent state (including the LLM API key)
  // in Keystore-backed secure storage. Web builds keep the localStorage
  // fallback and migrate the legacy plaintext value on first native read.
  const [state, setState, ready] = useSecureLocalStorage<AgentState>(STORAGE_KEY, defaultState);
  if (!ready) {
    return (
      <div role="status" aria-live="polite" className="flex min-h-screen items-center justify-center text-sm text-muted-foreground">
        Loading secure agent state…
      </div>
    );
  }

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
  };

  return <AgentContext.Provider value={value}>{children}</AgentContext.Provider>;
}
