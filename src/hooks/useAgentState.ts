import { useContext } from 'react';

import { AgentContext, type AgentContextValue } from '@/contexts/AgentContext';

export function useAgentState(): AgentContextValue {
  const context = useContext(AgentContext);
  if (context === undefined) {
    throw new Error('useAgentState must be used within an AgentProvider');
  }
  return context;
}
