import { expect, it, vi } from 'vitest';
import { buildReleaseImpactTools } from './agent-tools-impact';

it('exposes a read-only release comparison and rejects unvalidated worker output', async () => {
  const worker = vi.fn(async () => ({ status: 'invented' }));
  const tool = buildReleaseImpactTools({ worker })[0];
  if (!tool) throw new Error('Expected release tool');
  expect(tool.name).toBe('get_release_impact');
  expect(tool.readOnly).toBe(true);
  expect(tool.description).toContain('user-confirmed');
  expect(tool.description).toContain('not causal proof');
  expect(tool.input.safeParse({ appId: 'app', releasedOn: 'unknown' }).success).toBe(false);
  const input = tool.input.parse({
    appId: '11111111-1111-4111-8111-111111111111',
    releasedOn: '2026-11-08',
  });
  await expect(tool.run(input)).rejects.toThrow();
  expect(worker).toHaveBeenCalledWith('release.impact', input);
});
