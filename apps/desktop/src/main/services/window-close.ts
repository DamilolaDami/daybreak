import type { AppSettings } from '@daybreak/contracts';

export function handleWindowClose(deps: {
  quitting: boolean;
  behavior: AppSettings['closeBehavior'];
  preventDefault(): void;
  hide(): void;
  minimize(): void;
  quit(): void;
}) {
  if (deps.quitting) return;
  deps.preventDefault();
  if (deps.behavior === 'quit') deps.quit();
  else if (deps.behavior === 'minimize') deps.minimize();
  else deps.hide();
}
