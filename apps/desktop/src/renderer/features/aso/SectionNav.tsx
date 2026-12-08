import { useEffect, useRef, useState } from 'react';
import { Button, cn } from '@daybreak/ui';
import { CHAPTERS } from './chapters';

const SECTIONS = CHAPTERS;

/**
 * Scroll to a section and move focus there, so keyboard users land on it too.
 * Only the page's own scroller moves: scrollIntoView would also scroll
 * clipped ancestors sideways (the hidden agent panel makes the shell wider
 * than the window), shifting the whole app.
 */
export function jump(id: string) {
  const heading = document.getElementById(id);
  if (!heading) return;
  const box = heading.closest('section') ?? heading;
  const page = scroller(box);
  const reduce = window.matchMedia?.('(prefers-reduced-motion: reduce)').matches;
  if (page?.scrollTo) {
    const gap = parseFloat(getComputedStyle(box).scrollMarginTop) || 0;
    const top =
      page.scrollTop + box.getBoundingClientRect().top - page.getBoundingClientRect().top - gap;
    page.scrollTo({ top, behavior: reduce ? 'auto' : 'smooth' });
  }
  if (!heading.hasAttribute('tabindex')) heading.setAttribute('tabindex', '-1');
  heading.focus({ preventScroll: true });
}

/** The nearest ancestor that scrolls vertically. */
function scroller(el: Element | null): HTMLElement | null {
  for (let p = el?.parentElement ?? null; p; p = p.parentElement) {
    const y = getComputedStyle(p).overflowY;
    if (y === 'auto' || y === 'scroll') return p;
  }
  return null;
}

/**
 * A bar that stays at the top of the page while it scrolls: it names the
 * page's four parts, marks the one you're reading, and jumps to any of them.
 */
export function SectionNav() {
  const [active, setActive] = useState<string>(SECTIONS[0].id);

  const bar = useRef<HTMLElement>(null);

  useEffect(() => {
    // Measured on scroll rather than observed once, because the parts load at
    // different times and an observer set up at mount would miss the late ones.
    let frame = 0;
    const measure = () => {
      frame = 0;
      // A part is "being read" once its top passes a third of the way down the
      // view: by then it fills most of the screen, even if its heading hasn't
      // reached the bar yet.
      const view = scroller(bar.current)?.getBoundingClientRect();
      const line = view ? view.top + view.height / 3 : window.innerHeight / 3;
      let current: string = SECTIONS[0].id;
      let last: string | null = null;
      for (const s of SECTIONS) {
        const el = document.getElementById(s.id);
        const box = el?.closest('section') ?? el;
        if (!box) continue;
        last = s.id;
        if (box.getBoundingClientRect().top <= line) current = s.id;
      }
      // At the very bottom the last part may never reach the line; it's the one being read.
      const page = scroller(bar.current);
      if (last && page && page.scrollTop + page.clientHeight >= page.scrollHeight - 4)
        current = last;
      setActive(current);
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(measure);
    };
    document.addEventListener('scroll', onScroll, { capture: true, passive: true });
    return () => {
      document.removeEventListener('scroll', onScroll, { capture: true });
      cancelAnimationFrame(frame);
    };
  }, []);

  return (
    // A floating control rather than a full-width strip: it sits on the page
    // background at any window width, and the current part reads at a glance.
    <nav
      ref={bar}
      aria-label="Parts of this page"
      className="sticky top-3 z-10 flex flex-wrap items-center gap-0.5 self-start rounded-xl border border-border bg-card/95 p-1 shadow-[0_1px_2px_rgb(0_0_0/0.05),0_8px_24px_-12px_rgb(0_0_0/0.2)] backdrop-blur"
    >
      {SECTIONS.map((s, i) => {
        const on = active === s.id;
        return (
          <Button
            key={s.id}
            variant="ghost"
            size="sm"
            tooltip={s.question}
            aria-current={on ? 'true' : undefined}
            className={cn(
              'h-7 rounded-lg px-2.5 text-[12.5px]',
              on
                ? 'bg-accent/[0.12] font-semibold text-accent hover:bg-accent/[0.16] hover:text-accent'
                : 'text-fg-muted',
            )}
            onClick={() => {
              setActive(s.id);
              jump(s.id);
            }}
          >
            <span
              aria-hidden="true"
              className={cn('font-mono tabular-nums', on ? '' : 'opacity-60')}
            >
              {String(i + 1).padStart(2, '0')}
            </span>
            {s.label}
          </Button>
        );
      })}
    </nav>
  );
}
