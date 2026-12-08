import type { FocusEvent, KeyboardEvent, PointerEvent } from 'react';

type On<E> = ((e: E) => void) | undefined;
type Pointer = PointerEvent<HTMLButtonElement>;
type Key = KeyboardEvent<HTMLButtonElement>;
type Focus = FocusEvent<HTMLButtonElement>;
interface Own {
  onPointerDown?: On<Pointer>;
  onPointerUp?: On<Pointer>;
  onPointerLeave?: On<Pointer>;
  onPointerCancel?: On<Pointer>;
  onKeyDown?: On<Key>;
  onKeyUp?: On<Key>;
  onBlur?: On<Focus>;
}

/**
 * Drives the press spring (.press in styles.css) through `data-pressed`.
 * - A trackpad tap can press and release inside one frame, so `:active`
 *   never paints; the attribute is held for at least MIN_MS so the dip lands.
 * - Enter never sets `:active`, so keyboard presses set it here too (Space
 *   as well, so both keys look the same).
 * Purely visual: clicks and key handling are untouched.
 */
const MIN_MS = 90;
const downAt = new WeakMap<Element, number>();

const press = (el: HTMLButtonElement) => {
  if (el.getAttribute('aria-disabled') === 'true') return;
  downAt.set(el, performance.now());
  el.setAttribute('data-pressed', '');
};

const release = (el: HTMLButtonElement) => {
  const t = downAt.get(el);
  if (t === undefined) return;
  downAt.delete(el);
  const wait = Math.max(0, MIN_MS - (performance.now() - t));
  setTimeout(() => {
    // Pressed again meanwhile: that press owns the attribute now.
    if (!downAt.has(el)) el.removeAttribute('data-pressed');
  }, wait);
};

const isPressKey = (e: Key) => e.key === 'Enter' || e.key === ' ';

export function pressHandlers(own: Own) {
  return {
    onPointerDown: (e: Pointer) => {
      own.onPointerDown?.(e);
      if (e.button === 0) press(e.currentTarget);
    },
    onPointerUp: (e: Pointer) => {
      own.onPointerUp?.(e);
      release(e.currentTarget);
    },
    onPointerLeave: (e: Pointer) => {
      own.onPointerLeave?.(e);
      release(e.currentTarget);
    },
    onPointerCancel: (e: Pointer) => {
      own.onPointerCancel?.(e);
      release(e.currentTarget);
    },
    onKeyDown: (e: Key) => {
      own.onKeyDown?.(e);
      // Held keys repeat keydown; the first one is the press.
      if (isPressKey(e) && !e.repeat) press(e.currentTarget);
    },
    onKeyUp: (e: Key) => {
      own.onKeyUp?.(e);
      if (isPressKey(e)) release(e.currentTarget);
    },
    onBlur: (e: Focus) => {
      own.onBlur?.(e);
      // Enter can move focus (a dialog opens) before its keyup arrives.
      release(e.currentTarget);
    },
  };
}
