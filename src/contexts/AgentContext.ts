import { createContext } from 'react';

import type {
  AgentSkill,
  AgentState,
  GeneratedFridaScript,
  GeneratedMod,
  LLMConfig,
  MCPServer,
} from '@/lib/agentTypes';
import type { GeneratedFile, ModSpec } from '@/lib/modGenerator';

export interface AgentContextValue {
  state: AgentState;
  ready: boolean;
  setLLM: (llm: LLMConfig | null) => void;
  addSkill: (skill: AgentSkill) => void;
  removeSkill: (id: string) => void;
  addMcpServer: (server: MCPServer) => void;
  removeMcpServer: (id: string) => void;
  addMod: (mod: GeneratedMod) => void;
  removeMod: (id: string) => void;
  addFridaScript: (script: GeneratedFridaScript) => void;
  removeFridaScript: (id: string) => void;
  /** Build and store an agent-generated module; returns a short summary. */
  generateMod: (spec: ModSpec, files: GeneratedFile[]) => Promise<string>;
  /** Store an agent-generated Frida script; returns a short summary. */
  generateFridaHook: (target: string, script: string) => Promise<string>;
}

export const AgentContext = createContext<AgentContextValue | undefined>(undefined);
