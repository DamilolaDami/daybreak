// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import { useAgent } from '../lib/agent-store';
import { useUi } from '../lib/ui-store';
import { isTight, sidebarVisible, toggleSidebarFitting } from './fit';

const setWidth = (w: number) =>
  Object.defineProperty(window, 'innerWidth', { configurable: true, value: w });

afterEach(() => {
  setWidth(1440);
  useUi.setState({ sidebarOpen: true });
  useAgent.setState({ open: true });
});

describe('sidebar and agent fitting', () => {
  it('keeps a usable page: tight below sidebar + agent + 600px', () => {
    expect(isTight(1227)).toBe(true);
    expect(isTight(1228)).toBe(false);
    expect(sidebarVisible(true, true, true)).toBe(false);
    expect(sidebarVisible(true, false, true)).toBe(true);
    expect(sidebarVisible(true, true, false)).toBe(true);
  });

  it('in a tight window, showing the sidebar closes the agent', () => {
    setWidth(1024);
    useUi.setState({ sidebarOpen: true });
    useAgent.setState({ open: true });
    toggleSidebarFitting();
    expect(useAgent.getState().open).toBe(false);
    expect(useUi.getState().sidebarOpen).toBe(true);
  });

  it('in a wide window, the sidebar button just hides the sidebar', () => {
    setWidth(1440);
    useUi.setState({ sidebarOpen: true });
    useAgent.setState({ open: true });
    toggleSidebarFitting();
    expect(useUi.getState().sidebarOpen).toBe(false);
    expect(useAgent.getState().open).toBe(true);
  });
});
