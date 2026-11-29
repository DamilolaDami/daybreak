import type { ReactNode, RefObject } from 'react';
import type { AgentEngine } from '@daybreak/contracts';
import { Button, cn } from '@daybreak/ui';
import { InboxIcon, LockIcon, PlanIcon, SunriseIcon } from '../../icons';
import { useAgent } from '../../lib/agent-store';
import { useAgentStatus } from '../../lib/ipc';
import { AgentMark } from '../agent/AgentMark';
import { ChoiceCard } from '../apps/steps/parts';
import { BriefPreview } from './previews';

export type HeadingRef = RefObject<HTMLHeadingElement | null>;

export function Title({
  heading,
  children,
  lede,
}: {
  heading: HeadingRef;
  children: ReactNode;
  lede: ReactNode;
}) {
  return (
    <>
      <h1
        ref={heading}
        tabIndex={-1}
        className="mt-1 text-[34px] leading-[1.1] font-semibold tracking-[-0.03em] text-balance outline-none"
      >
        {children}
      </h1>
      <p className="mt-4 max-w-[54ch] text-[14.5px] leading-6 text-fg-muted">{lede}</p>
    </>
  );
}

export function WelcomeStep({ heading }: { heading: HeadingRef }) {
  return (
    <>
      <Title
        heading={heading}
        lede="Your reviews, crashes and sales, turned into a short list every morning."
      >
        Good morning.
        <br />
        Let’s get your apps ready for it.
      </Title>
      <div className="mt-9">
        <BriefPreview />
      </div>
      <ul className="mt-7 grid grid-cols-3 gap-4 max-[900px]:grid-cols-1">
        {PROMISES.map(({ icon: Icon, title, text }) => (
          <li key={title} className="flex items-start gap-3">
            <span
              aria-hidden="true"
              className="flex size-8 shrink-0 items-center justify-center rounded-lg bg-accent/10 text-accent [&>svg]:size-4"
            >
              <Icon />
            </span>
            <span className="min-w-0">
              <span className="block text-[13px] font-semibold">{title}</span>
              <span className="block text-[12.5px] leading-5 text-fg-muted">{text}</span>
            </span>
          </li>
        ))}
      </ul>
      <p className="mt-6 flex items-center gap-2 text-[12.5px] text-fg-muted">
        <span aria-hidden="true" className="[&>svg]:size-3.5">
          <LockIcon />
        </span>
        Everything stays on this Mac. Keys are encrypted and never shown to agents.
      </p>
    </>
  );
}

/** One short line each; the example brief above does the explaining. */
const PROMISES = [
  { icon: SunriseIcon, title: 'Brief', text: 'Three things, every morning' },
  { icon: InboxIcon, title: 'Drafts', text: 'Replies and notes, ready to send' },
  { icon: PlanIcon, title: 'Plans', text: 'Nothing changes until you approve' },
];

const NAME: Record<AgentEngine, string> = { claude: 'Claude Code', codex: 'Codex' };

export function AgentStep({ heading }: { heading: HeadingRef }) {
  const q = useAgentStatus();
  const { engine, setEngine } = useAgent();
  const engines = q.data?.engines ?? [];
  const ready = engines.some((e) => e.installed && e.signedIn !== false);
  return (
    <>
      <Title
        heading={heading}
        lede="Daybreak runs the coding agent you already use, on your existing subscription. It can read and draft; it can’t change a store or a repo on its own."
      >
        Pick your agent
      </Title>
      <div role="radiogroup" aria-label="Agent" className="mt-8 flex flex-col gap-3">
        {q.isPending && (
          <p className="text-[13px] text-fg-muted" role="status">
            Looking for agents on this Mac…
          </p>
        )}
        {engines.map((s) => {
          const ok = s.installed && s.signedIn !== false;
          return (
            <ChoiceCard
              key={s.engine}
              role="radio"
              checked={engine === s.engine}
              onToggle={() => setEngine(s.engine)}
              icon={<AgentMark engine={s.engine} size="sm" />}
              title={NAME[s.engine]}
              detail={
                <span className="flex items-center gap-1.5">
                  <span
                    aria-hidden="true"
                    className={cn('size-1.5 rounded-full', ok ? 'bg-success' : 'bg-fg-muted/50')}
                  />
                  {!s.installed
                    ? 'Not installed'
                    : s.signedIn === false
                      ? `Installed · run ${s.loginCommand} in a terminal to sign in`
                      : `Ready${s.billing === 'subscription' ? ' · uses your subscription' : ''}`}
                </span>
              }
            />
          );
        })}
      </div>
      {!q.isPending && !ready && (
        <div className="mt-4 flex items-center gap-3 text-[13px] text-fg-muted">
          <span className="flex-1">
            Install Claude Code or Codex and sign in, then check again. You can also continue and
            set this up later.
          </span>
          <Button size="sm" loading={q.isFetching} onClick={() => void q.refetch()}>
            Check again
          </Button>
        </div>
      )}
    </>
  );
}
