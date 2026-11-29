import { ipcMain, type IpcMainInvokeEvent } from 'electron';
import {
  channels,
  contract,
  type Channel,
  type Output,
  type ParsedInput,
  type Result,
} from '@daybreak/contracts';
import { toAppError } from '@daybreak/core';

export type Handlers = { [C in Channel]: (input: ParsedInput<C>) => Promise<Output<C>> };

/** Every channel: trusted sender → Zod-validated input → handler → validated output. */
export function registerIpc(handlers: Handlers, isTrusted: (e: IpcMainInvokeEvent) => boolean) {
  for (const channel of channels) {
    ipcMain.handle(channel, async (event, raw: unknown): Promise<Result<unknown>> => {
      if (!isTrusted(event))
        return { ok: false, error: { code: 'FORBIDDEN', message: 'Untrusted sender' } };
      const parsed = contract[channel].input.safeParse(raw ?? {});
      if (!parsed.success) {
        return { ok: false, error: { code: 'INVALID_INPUT', message: parsed.error.message } };
      }
      try {
        const handler = handlers[channel] as (i: unknown) => Promise<unknown>;
        const out = contract[channel].output.parse(await handler(parsed.data));
        return { ok: true, data: out };
      } catch (err) {
        console.error(`[ipc] ${channel} failed`, err);
        return { ok: false, error: toAppError(err) };
      }
    });
  }
}
