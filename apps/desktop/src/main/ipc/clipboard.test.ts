import { expect, it, vi } from 'vitest';
import { contract } from '@daybreak/contracts';
import { buildClipboardHandlers } from './clipboard';
it('copies bounded plain text through the typed main handler', async () => {
  const writeText = vi.fn();
  const input = contract['app.copyText'].input.parse({ text: 'const x = "$HOME";\n' });
  const output = await buildClipboardHandlers({ writeText })['app.copyText'](input);
  expect(contract['app.copyText'].output.parse(output)).toEqual({ ok: true });
  expect(writeText).toHaveBeenCalledWith(input.text);
  expect(contract['app.copyText'].input.safeParse({ text: 'x'.repeat(100001) }).success).toBe(
    false,
  );
});
