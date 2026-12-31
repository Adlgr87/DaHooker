import { createContext } from 'react';

import type {
  AgentSkill,
  AgentState,
  LLMConfig,
  MCPServer,
} from '@/lib/agentTypes';

export interface AgentContextValue {
  state: AgentState;
  ready: boolean;
  setLLM: (llm: LLMConfig | null) => void;
  addSkill: (skill: AgentSkill) => void;
  removeSkill: (id: string) => void;
  addMcpServer: (server: MCPServer) => void;
  removeMcpServer: (id: string) => void;
}

export const AgentContext = createContext<AgentContextValue | undefined>(undefined);
