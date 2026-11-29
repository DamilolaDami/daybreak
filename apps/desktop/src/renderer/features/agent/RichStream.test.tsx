// @vitest-environment jsdom
import { cleanup, render, screen, within } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import axe from 'axe-core';
import { afterEach, expect, it, vi } from 'vitest';
import { ChatCardSchema, ChatChartSchema } from '@daybreak/contracts';
import { Markdown } from './Markdown';
import { ChatCard } from './rich/ChatCard';
import { ChatChart } from './rich/ChatChart';
import { useUi } from '../../lib/ui-store';
import { useAgent } from '../../lib/agent-store';
import { chatActionCommands } from './rich/actions';
import { embeddedChatCards } from './rich/card-fences';

const clients: QueryClient[] = [];
const input = {
  id: 'status',
  title: 'Investigation',
  blocks: [
    { kind: 'callout', title: 'Coverage', tone: 'info', body: '**Synced** reports only' },
    { kind: 'checklist', title: 'Checks', items: [{ label: 'Reports read', status: 'done' }] },
  ],
  actions: [{ kind: 'open_settings', label: 'Open appearance', section: 'appearance' }],
};
function mount(element: React.ReactNode) {
  const invoke = vi.fn(async (channel: string) => ({
    ok: true,
    data: channel === 'apps.list' ? [] : { ok: true },
  }));
  Object.defineProperty(window, 'daybreak', { configurable: true, value: { invoke } });
  const client = new QueryClient({ defaultOptions: { queries: { retry: false } } });
  clients.push(client);
  return {
    ...render(<QueryClientProvider client={client}>{element}</QueryClientProvider>),
    invoke,
  };
}
afterEach(() => {
  cleanup();
  clients.splice(0).forEach((c) => c.clear());
  useAgent.setState({ pending: false, messages: [] });
});
it('renders GFM safely, preserving footnotes and suppressing remote images and executable links', () => {
  const { container } = mount(
    <Markdown
      text={
        '# Findings\n\n| Metric | Value |\n| --- | --- |\n| Downloads | 0 |\n\n- [x] Read reports\n\n[Safe](https://example.com) [Unsafe](javascript:alert(1)) ![Remote](https://example.com/image.png)\n\nFact[^1]\n\n[^1]: Saved reports\n\n<script>alert(1)</script>'
      }
    />,
  );
  expect(screen.getByRole('heading', { name: 'Findings' })).toBeTruthy();
  expect(screen.getByRole('table')).toBeTruthy();
  expect(screen.getByRole('img', { name: 'Completed' })).toBeTruthy();
  expect(screen.getByRole('link', { name: /Safe/ }).getAttribute('href')).toBe(
    'https://example.com/',
  );
  expect(screen.queryByRole('link', { name: 'Unsafe' })).toBeNull();
  expect(container.querySelector('img, script')).toBeNull();
  expect(screen.getByRole('link', { name: '1' }).getAttribute('href')).toBe('#user-content-fn-1');
});
it('waits for complete custom fences and falls back without crashing for malformed cards', () => {
  const partial = '```daybreak\n' + JSON.stringify(input);
  const view = mount(<Markdown text={partial} streaming />);
  expect(screen.getByRole('status').textContent).toContain('Preparing');
  expect(screen.queryByRole('region', { name: 'Investigation' })).toBeNull();
  view.rerender(
    <QueryClientProvider client={clients[0] ?? new QueryClient()}>
      <Markdown text={partial + '\n```'} />
    </QueryClientProvider>,
  );
  expect(screen.getByRole('region', { name: 'Investigation' })).toBeTruthy();
  expect(embeddedChatCards('````text\n' + partial + '\n```\n````')).toEqual([]);
  view.rerender(
    <QueryClientProvider client={clients[0] ?? new QueryClient()}>
      <Markdown text={'```daybreak\n{"oops":true}\n```'} />
    </QueryClientProvider>,
  );
  expect(screen.getByText('This card could not be displayed.')).toBeTruthy();
});
it('copies code by keyboard through IPC with a dismissible focus tooltip', async () => {
  const user = userEvent.setup();
  const { invoke, container } = mount(<Markdown text={'```ts\nconst answer = 42;\n```'} />);
  await user.tab();
  const button = screen.getByRole('button', { name: 'Copy code' });
  expect(document.activeElement).toBe(button);
  const tip = document.getElementById(button.getAttribute('aria-describedby') ?? '');
  expect(tip?.hasAttribute('data-open')).toBe(true);
  await user.keyboard('{Escape}');
  expect(tip?.hasAttribute('data-open')).toBe(false);
  await user.keyboard('{Enter}');
  await screen.findByRole('button', { name: 'Copied' });
  expect(invoke).toHaveBeenCalledWith('app.copyText', { text: 'const answer = 42;' });
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});
it('exposes exact chart values by keyboard, keeping gaps, zero and negative values distinct', async () => {
  const user = userEvent.setup();
  const chart = ChatChartSchema.parse({
    kind: 'chart',
    title: 'Trend',
    style: 'line',
    format: { kind: 'count' },
    source: 'Saved reports',
    labels: ['Mon', 'Tue', 'Wed', 'Thu'],
    series: [{ name: 'Count', values: [0, null, -2, 4] }],
  });
  const { container } = mount(<ChatChart chart={chart} />);
  expect(container.querySelector('path')?.getAttribute('d')?.match(/M/g)).toHaveLength(2);
  await user.tab();
  const select = screen.getByRole('combobox', { name: 'Data point in Trend' });
  expect(document.activeElement).toBe(select);
  await user.selectOptions(select, '1');
  expect(container.querySelector('.chat-chart-values')?.textContent).toContain('No data');
  await user.selectOptions(select, '2');
  expect(container.querySelector('.chat-chart-values')?.textContent).toContain('-2');
  await user.tab();
  expect(document.activeElement).toBe(screen.getByText('View chart data'));
  // jsdom does not implement native summary activation from keyboard events.
  await user.click(screen.getByText('View chart data'));
  expect(screen.getByText('View chart data').parentElement?.hasAttribute('open')).toBe(true);
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});
it('opens normal UI flows from cards and exposes the same actions in the command palette', async () => {
  const user = userEvent.setup();
  const card = ChatCardSchema.parse(input);
  const { container } = mount(<ChatCard card={card} />);
  const actions = within(screen.getByRole('group', { name: 'Actions for Investigation' }));
  await user.tab();
  await user.keyboard('{Enter}');
  expect(useUi.getState().settingsSection).toBe('appearance');
  expect(actions.getByRole('button', { name: 'Open appearance' })).toBeTruthy();
  const commands = chatActionCommands(
    [{ id: 'message', role: 'assistant', parts: [{ kind: 'presentation', card }] }],
    [],
    false,
  );
  expect(commands[0]?.label).toBe('Open appearance');
  expect(
    (await axe.run(container, { rules: { 'color-contrast': { enabled: false } } })).violations,
  ).toEqual([]);
});
it('virtualizes long Markdown lists and tables', () => {
  const { container } = mount(
    <Markdown
      text={
        Array.from({ length: 100 }, (_, i) => `- Item ${i}`).join('\n') +
        '\n\n| A | B |\n| --- | --- |\n' +
        Array.from({ length: 100 }, (_, i) => `| Row ${i} | value |`).join('\n')
      }
    />,
  );
  expect(screen.getByRole('region', { name: 'Scrollable bullet list, 100 items' })).toBeTruthy();
  expect(screen.getByRole('region', { name: 'Scrollable table, 100 rows' })).toBeTruthy();
  expect(container.querySelectorAll('li').length).toBeLessThan(30);
  expect(container.querySelectorAll('tr').length).toBeLessThan(30);
});
