import { useId, useState } from 'react';
import { Button } from '@daybreak/ui';

/**
 * The five facts a newcomer needs to read the rest of the page, behind one
 * toggle so they stay out of the way of people who already know them.
 */
export function Primer() {
  const [open, setOpen] = useState(false);
  const id = useId();
  return (
    <div className="mt-3 border-t border-border pt-3">
      <Button
        size="sm"
        variant="ghost"
        aria-expanded={open}
        aria-controls={id}
        className="-ml-2 text-[12.5px] text-accent"
        onClick={() => setOpen(!open)}
      >
        <span aria-hidden="true" className={open ? 'inline-block rotate-90' : 'inline-block'}>
          ›
        </span>
        New to App Store search? How it works in one minute
      </Button>
      <ul
        id={id}
        hidden={!open}
        className="mt-2 flex list-disc flex-col gap-1.5 pl-5 text-[13px] text-fg-muted marker:text-fg/30"
      >
        <li>
          <span className="font-medium text-fg">People find apps two ways.</span> They search, or
          they browse the Today tab, charts and categories. Search is the part you can steer.
        </li>
        <li>
          <span className="font-medium text-fg">Search reads only three fields:</span> your app’s
          name (30 characters), subtitle (30) and a hidden keyword field (100). The description
          doesn’t count.
        </li>
        <li>
          <span className="font-medium text-fg">Every search has a ranking.</span> #1 is the top
          result. The top 10 is what people see without scrolling; few scroll past 30.
        </li>
        <li>
          <span className="font-medium text-fg">Then your page has to convince.</span> Of the people
          who open it, the share who tap Get depends on your icon, screenshots and ratings.
        </li>
        <li>
          <span className="font-medium text-fg">Nothing changes on its own.</span> Daybreak drafts
          each change as a plan; it reaches the App Store only after you approve it, and name,
          subtitle and keywords go live with your next release.
        </li>
      </ul>
    </div>
  );
}
