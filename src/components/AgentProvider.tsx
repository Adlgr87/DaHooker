import { createContext, useContext, type ReactNode } from 'react';

import { useLocalStorage } from '@/hooks/useLocalStorage';
import type {
  AgentSkill,
  AgentState,
  LLMConfig,
  MCPServer,
} from '@/lib/agentTypes';

const STORAGE_KEY = 'jsxpox:agent';

const defaultState: AgentState = {
  llm: null,
  skills: [],
  mcpServers: [],
};

export interface AgentContextValue {
  state: AgentState;
  setLLM: (llm: LLMConfig | null) => void;
  addSkill: (skill: AgentSkill) => void;
  removeSkill: (id: string) => void;
  addMcpServer: (server: MCPServer) => void;
  removeMcpServer: (id: string) => void;
}

const AgentContext = createContext<AgentContextValue | undefined>(undefined);

export function AgentProvider({ children }: { children: ReactNode }) {
  const [state, setState] = useLocalStorage<AgentState>(STORAGE_KEY, defaultState);

  const setLLM = (llm: LLMConfig | null) => {
    setState((prev) => ({ ...prev, llm }));
  };

  const addSkill = (skill: AgentSkill) => {
    setState((prev) => ({ ...prev, skills: [...prev.skills, skill] }));
  };

  const removeSkill = (id: string) => {
    setState((prev) => ({
      ...prev,
      skills: prev.skills.filter((skill) => skill.id !== id),
    }));
  };

  const addMcpServer = (server: MCPServer) => {
    setState((prev) => ({
      ...prev,
      mcpServers: [...prev.mcpServers, server],
    }));
  };

  const removeMcpServer = (id: string) => {
    setState((prev) => ({
      ...prev,
      mcpServers: prev.mcpServers.filter((server) => server.id !== id),
    }));
  };

  return (
    <AgentContext.Provider
      value={{
        state,
        setLLM,
        addSkill,
        removeSkill,
        addMcpServer,
        removeMcpServer,
      }}
    >
      {children}
    </AgentContext.Provider>
  );
}

export function useAgentState(): AgentContextValue {
  const context = useContext(AgentContext);
  if (context === undefined) {
    throw new Error('useAgentState must be used within an AgentProvider');
  }
  return context;
}
