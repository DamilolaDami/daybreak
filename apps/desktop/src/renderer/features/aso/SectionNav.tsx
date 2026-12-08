import { useEffect, useRef, useState } from 'react';
import { Button, cn } from '@daybreak/ui';

/** The four parts of the Search & ASO page, in page order, by heading id. */
export const SECTIONS = [
  { id: 'aso-funnel', label: 'Traffic', hint: 'How many people see, visit and download' },
  { id: 'aso-keywords', label: 'Search ranks', hint: 'Where you rank for the words you track' },
  { id: 'aso-audit', label: 'Your listing', hint: 'What App Store search reads, and ideas to add' },
  { id: 'aso-impact', label: 'Changes', hint: 'Whether what you changed helped, and page tests' },
] as const;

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
      const line = (bar.current?.getBoundingClientRect().bottom ?? 0) + 24;
      let current: string = SECTIONS[0].id;
      let last: string | null = null;
      for (const s of SECTIONS) {
        const el = document.getElementById(s.id);
        const box = el?.closest('section') ?? el;
        if (!box) continue;
        last = s.id;
        if (box.getBoundingClientRect().top <= line) current = s.id;
      }
      // At the very bottom the last part may never reach the top; it's the one being read.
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
    <nav
      ref={bar}
      aria-label="Parts of this page"
      className="sticky top-0 z-10 -mx-8 -mb-2 flex flex-wrap items-center gap-1 border-b border-border bg-bg/90 px-8 py-2 backdrop-blur"
    >
      {SECTIONS.map((s, i) => (
        <Button
          key={s.id}
          variant="ghost"
          size="sm"
          tooltip={s.hint}
          aria-current={active === s.id ? 'true' : undefined}
          className={cn(
            'text-[12.5px]',
            active === s.id ? 'bg-fg/[0.07] text-fg' : 'text-fg-muted',
          )}
          onClick={() => {
            setActive(s.id);
            jump(s.id);
          }}
        >
          <span aria-hidden="true" className="text-fg-muted tabular-nums">
            {i + 1}
          </span>
          {s.label}
        </Button>
      ))}
    </nav>
  );
}
