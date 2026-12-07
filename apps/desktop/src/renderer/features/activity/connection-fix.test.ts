import { describe, expect, it } from 'vitest';
import { problemHeadline, type Connection } from './connection-fix';

const conn = (over: Partial<Connection>): Connection => ({
  id: 'reviews:a1',
  source: 'reviews',
  scopeId: 'a1',
  label: 'Pace Notes reviews',
  detail: '',
  appId: 'a1',
  status: 'error',
  attemptedAt: null,
  lastSuccessAt: null,
  errorCode: 'AUTH_EXPIRED',
  canCheck: true,
  ...over,
});
const name = (id: string) => (id === 'a1' ? 'Pace Notes' : null);

describe('problemHeadline', () => {
  it('names the app and what stopped', () => {
    expect(problemHeadline([conn({})], name)).toBe('Pace Notes reviews stopped syncing');
  });
  it('says what to set up, and counts the rest', () => {
    expect(problemHeadline([conn({ source: 'crashes', status: 'setup' }), conn({})], name)).toBe(
      '2 issues: Set up crashes for Pace Notes',
    );
  });
  it('falls back to the connection label without an app', () => {
    expect(problemHeadline([conn({ appId: null })], name)).toBe(
      'Pace Notes reviews stopped syncing',
    );
    expect(problemHeadline([], name)).toBeNull();
  });
});
