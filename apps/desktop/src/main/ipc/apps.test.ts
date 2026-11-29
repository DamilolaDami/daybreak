import { expect, it, vi } from 'vitest';
import { contract } from '@daybreak/contracts';
import { buildAppRemovalHandlers } from './apps';
const appId = '11111111-1111-4111-8111-111111111111';
it('validates explicit confirmation, forwards removal to the worker and validates its result', async () => {
  const call = vi.fn(async () => ({ removed: true }));
  const handler = buildAppRemovalHandlers({ call }, { currentTurn: () => null })['apps.remove'];
  expect(contract['apps.remove'].input.safeParse({ appId }).success).toBe(false);
  expect(contract['apps.remove'].input.safeParse({ appId, confirmed: false }).success).toBe(false);
  const input = contract['apps.remove'].input.parse({ appId, confirmed: true });
  expect(await handler(input)).toEqual(contract['apps.remove'].output.parse({ removed: true }));
  expect(call).toHaveBeenCalledWith('apps.remove', input);
  call.mockResolvedValueOnce({ removed: false });
  await expect(handler(input)).rejects.toThrow();
});
it('does not remove apps while an agent turn is using the connected apps', async () => {
  const call = vi.fn();
  const handler = buildAppRemovalHandlers({ call }, { currentTurn: () => 'active' })['apps.remove'];
  await expect(handler({ appId, confirmed: true })).rejects.toMatchObject({ code: 'UNAVAILABLE' });
  expect(call).not.toHaveBeenCalled();
});
