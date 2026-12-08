import type { PointerEvent } from 'react';

type Handler = ((e: PointerEvent<HTMLButtonElement>) => void) | undefined;
interface Own {
  onPointerDown?: Handler;
  onPointerUp?: Handler;
  onPointerLeave?: Handler;
  onPointerCancel?: Handler;
}

/**
 * A trackpad tap can press and release inside one frame, so `:active` never
 * paints and the press spring (.press in styles.css) never shows. This holds
 * `data-pressed` for at least MIN_MS, long enough for the dip to land; the
 * release spring then runs from there. Purely visual: clicks are untouched.
 */
const MIN_MS = 90;
const downAt = new WeakMap<Element, number>();

export function pressHandlers(own: Own) {
  const release = (e: PointerEvent<HTMLButtonElement>) => {
    const el = e.currentTarget;
    const t = downAt.get(el);
    if (t === undefined) return;
    downAt.delete(el);
    const wait = Math.max(0, MIN_MS - (performance.now() - t));
    setTimeout(() => {
      // Pressed again meanwhile: that press owns the attribute now.
      if (!downAt.has(el)) el.removeAttribute('data-pressed');
    }, wait);
  };
  return {
    onPointerDown: (e: PointerEvent<HTMLButtonElement>) => {
      own.onPointerDown?.(e);
      const el = e.currentTarget;
      if (e.button !== 0 || el.getAttribute('aria-disabled') === 'true') return;
      downAt.set(el, performance.now());
      el.setAttribute('data-pressed', '');
    },
    onPointerUp: (e: PointerEvent<HTMLButtonElement>) => {
      own.onPointerUp?.(e);
      release(e);
    },
    onPointerLeave: (e: PointerEvent<HTMLButtonElement>) => {
      own.onPointerLeave?.(e);
      release(e);
    },
    onPointerCancel: (e: PointerEvent<HTMLButtonElement>) => {
      own.onPointerCancel?.(e);
      release(e);
    },
  };
}
