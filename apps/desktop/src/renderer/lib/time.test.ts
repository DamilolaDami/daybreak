import { describe, expect, it } from 'vitest';
import { ago } from './time';

describe('ago', () => {
  const now = Date.UTC(2026, 10, 28, 12);
  it('reads naturally', () => {
    expect(ago(now - 10_000, now)).toBe('just now');
    expect(ago(now - 5 * 60_000, now)).toBe('5 min ago');
    expect(ago(now - 3 * 3_600_000, now)).toBe('3 h ago');
    expect(ago(now - 30 * 3_600_000, now)).toBe('Yesterday');
    expect(ago(now - 10 * 86_400_000, now)).toMatch(/18|Nov/);
  });
});
