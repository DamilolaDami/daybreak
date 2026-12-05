import { useSyncExternalStore } from 'react';
import { useAgent } from '../lib/agent-store';
import { useUi } from '../lib/ui-store';

export const SIDEBAR_WIDTH = 248;
export const AGENT_WIDTH = 380;
/** Below this the page's own layouts can't work (cards, charts, forms). */
export const MIN_PAGE_WIDTH = 600;

/** Too narrow for the sidebar, the agent and a usable page side by side. */
export const isTight = (width = window.innerWidth) =>
  width < SIDEBAR_WIDTH + AGENT_WIDTH + MIN_PAGE_WIDTH;

const subscribe = (onChange: () => void) => {
  window.addEventListener('resize', onChange);
  return () => window.removeEventListener('resize', onChange);
};

export const useTight = () => useSyncExternalStore(subscribe, () => isTight());

/** Whether the sidebar shows: in a tight window it makes way for the open agent. */
export const sidebarVisible = (sidebarOpen: boolean, agentOpen: boolean, tight: boolean) =>
  sidebarOpen && !(tight && agentOpen);

/**
 * The sidebar button and ⌘\. In a tight window the sidebar and the agent take
 * turns: showing the sidebar closes the agent. The user's sidebar preference
 * is never changed by the window size alone.
 */
export function toggleSidebarFitting() {
  const ui = useUi.getState();
  const agent = useAgent.getState();
  const tight = isTight();
  if (sidebarVisible(ui.sidebarOpen, agent.open, tight)) {
    ui.toggleSidebar();
    return;
  }
  if (tight && agent.open) agent.toggle();
  if (!ui.sidebarOpen) ui.toggleSidebar();
}
