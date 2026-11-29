import { expect, it, vi } from 'vitest';
import { contract, UpdateStatusSchema } from '@daybreak/contracts';
import { buildUpdateHandlers } from './updates';
it('round-trips update status and keeps the download URL out of renderer input', async () => {
  const status = UpdateStatusSchema.parse({
    state: 'current',
    currentVersion: '0.2.0',
    checkedAt: 1,
  });
  const check = vi.fn(async () => status);
  const download = vi.fn(async () => contract['updates.download'].output.parse({ opened: true }));
  const handlers = buildUpdateHandlers({
    check,
    download,
    install: vi.fn(async () => ({ restarting: true as const })),
  });
  expect(await handlers['updates.check'](contract['updates.check'].input.parse({}))).toEqual(
    status,
  );
  expect(check).toHaveBeenCalledWith(false);
  expect(await handlers['updates.download']({})).toEqual({ opened: true });
  check.mockResolvedValueOnce({ ...status, currentVersion: 'not-a-version' });
  await expect(handlers['updates.check']({ force: true })).rejects.toThrow();
});
