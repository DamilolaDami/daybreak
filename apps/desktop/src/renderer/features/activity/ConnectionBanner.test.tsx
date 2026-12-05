// @vitest-environment jsdom
import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, expect, it, vi } from 'vitest';
import type { ActivityData } from '@daybreak/contracts';
import { ConnectionBanner } from './ConnectionBanner';
import { fixFor } from './connection-fix';

type Connection = ActivityData['connections'][number];
const conn = (over: Partial<Connection>): Connection => ({
  id: 'reviews:a1',
  source: 'reviews',
  scopeId: 'a1',
  label: 'EatWise reviews',
  detail: 'App Store',
  appId: 'a1',
  status: 'error',
  attemptedAt: 1,
  lastSuccessAt: null,
  errorCode: 'AUTH_EXPIRED',
  canCheck: true,
  ...over,
});
let connections: Connection[] = [];
vi.mock('../../lib/activity', () => ({
  useActivity: () => ({ data: { worker: 'ready', checkedAt: 1, data: { connections } } }),
  useActivityAction: () => ({ isPending: false, mutate: vi.fn() }),
}));
vi.mock('../../lib/ipc', () => ({
  useApps: () => ({
    data: [
      { id: 'a1', name: 'EatWise' },
      { id: 'a2', name: 'Other' },
    ],
  }),
}));
afterEach(cleanup);

it('shows only broken connections for this page and app', () => {
  connections = [
    conn({}),
    conn({ id: 'crashes:a1', source: 'crashes' }),
    conn({ id: 'reviews:a2', appId: 'a2', scopeId: 'a2' }),
    conn({ id: 'reviews:a3', status: 'setup', errorCode: null }),
  ];
  render(<ConnectionBanner sources={['reviews']} appId="a1" />);
  expect(screen.getByText('EatWise · Reviews')).toBeTruthy();
  expect(screen.queryByText(/Crashes/)).toBeNull();
  expect(screen.queryByText(/Other/)).toBeNull();
  expect(screen.getAllByRole('button', { name: 'Fix in Store keys' })).toHaveLength(1);
});

it('draws nothing when every connection is fine', () => {
  connections = [conn({ status: 'ok', errorCode: null })];
  const { container } = render(<ConnectionBanner sources={['reviews']} />);
  expect(container.innerHTML).toBe('');
});

it('offers the action that actually fixes each problem', () => {
  expect(fixFor(conn({ errorCode: 'AUTH_EXPIRED' })).kind).toBe('keys');
  expect(fixFor(conn({ errorCode: 'FORBIDDEN' })).kind).toBe('keys');
  expect(fixFor(conn({ errorCode: 'RATE_LIMITED' })).label).toBe('Try again');
  expect(fixFor(conn({ errorCode: 'UNAVAILABLE', canCheck: false })).kind).toBe('keys');
  expect(fixFor(conn({ status: 'setup', errorCode: null })).label).toBe('Set up');
});
