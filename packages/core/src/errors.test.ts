import { describe, expect, it } from 'vitest';
import { appError, toAppError } from './errors';

describe('toAppError', () => {
  it('keeps typed failures', () => {
    expect(toAppError(appError('RATE_LIMITED', 'Slow down', true))).toEqual({
      code: 'RATE_LIMITED',
      message: 'Slow down',
      retryable: true,
    });
  });

  it('never leaks raw error messages', () => {
    const e = toAppError(new Error('ECONNRESET at secret-host:443 key=sk-123'));
    expect(e.code).toBe('UNKNOWN');
    expect(e.message).not.toContain('sk-123');
  });
});
