import type { AppEvent, Channel, Input, Output, Result } from '@daybreak/contracts';

export interface DaybreakBridge {
  /** Static facts about the window, read synchronously before first paint. */
  chrome: { translucent: boolean; platform: string };
  invoke<C extends Channel>(channel: C, input: Input<C>): Promise<Result<Output<C>>>;
  onEvent(cb: (e: AppEvent) => void): () => void;
}

declare global {
  interface Window {
    daybreak: DaybreakBridge;
  }
}
