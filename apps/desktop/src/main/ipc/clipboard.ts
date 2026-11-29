import type { Handlers } from './register';

export function buildClipboardHandlers(clipboard: {
  writeText(text: string): void;
}): Pick<Handlers, 'app.copyText'> {
  return {
    'app.copyText': async ({ text }) => {
      clipboard.writeText(text);
      return { ok: true };
    },
  };
}
