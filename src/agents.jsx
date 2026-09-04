import React, { useState, useEffect } from 'react';
/* Worker status — polled once, shared with everyone that needs it.
 * `useAgents()` is a hook consumed by Sidebar (footer pulse) and
 * AgentAdminPanel / AdminLogPanel (status table). Without this context
 * those panels were reading a window-level global that only updated
 * when the Sidebar happened to be mounted, so the Admin views showed
 * stale status between mutations. */
const AgentsContext = React.createContext([]);
function AgentsProvider({ children }) {
  const [agents, setAgents] = useState([]);
  useEffect(() => {
    let abort = false;
    const poll = async () => {
      try {
        const r = await fetch('/api/workers/status');
        if (!r.ok) throw new Error(`HTTP ${r.status}`);
        const rows = await r.json();
        if (!abort) setAgents(Array.isArray(rows) ? rows : []);
      } catch {}
    };
    poll();
    const id = setInterval(poll, 8000);
    window.addEventListener('vh:refresh', poll);
    return () => { abort = true; clearInterval(id); window.removeEventListener('vh:refresh', poll); };
  }, []);
  return React.createElement(AgentsContext.Provider, { value: agents }, children);
}
function useAgents() {
  return React.useContext(AgentsContext);
}


export { AgentsProvider, useAgents };
