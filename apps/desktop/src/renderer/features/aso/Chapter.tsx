import type { ReactNode } from 'react';
import { cn } from '@daybreak/ui';
import type { Answer } from './chapters';

const DOT: Record<Answer['tone'], string> = {
  good: 'bg-success',
  bad: 'bg-danger',
  neutral: 'bg-fg/30',
};

/**
 * One part of the Search & ASO page: a numbered eyebrow that matches the
 * section bar, the question this part answers, and the answer in one plain
 * sentence, before any card or chart. Detail sits below, for those who want it.
 */
export function Chapter({
  id,
  n,
  label,
  question,
  answer,
  children,
}: {
  id: string;
  n: number;
  label: string;
  question: string;
  answer: Answer | undefined;
  children: ReactNode;
}) {
  return (
    <section aria-labelledby={id} className="flex flex-col gap-4 pt-6">
      <header className="flex flex-col gap-1.5">
        <p className="flex items-center gap-2 text-[11.5px] font-semibold tracking-[0.08em] text-fg-muted uppercase">
          <span className="font-mono text-accent tabular-nums">{String(n).padStart(2, '0')}</span>
          {label}
        </p>
        <h3
          id={id}
          tabIndex={-1}
          className="text-[22px] leading-tight font-semibold tracking-[-0.025em] outline-none focus-visible:ring-2 focus-visible:ring-ring focus-visible:ring-offset-4 focus-visible:ring-offset-bg"
        >
          {question}
        </h3>
        {answer ? (
          <AnswerLine answer={answer} />
        ) : (
          <p
            aria-hidden="true"
            className="h-6 w-80 max-w-full animate-pulse rounded-md bg-fg/[0.05] motion-reduce:animate-none"
          />
        )}
      </header>
      {children}
    </section>
  );
}

/** A question's answer in one sentence, led by a dot for good, bad or neutral. */
export function AnswerLine({ answer, className }: { answer: Answer; className?: string }) {
  return (
    <p
      className={cn('flex max-w-[72ch] items-baseline gap-2.5 text-[14.5px] leading-6', className)}
    >
      <span
        aria-hidden="true"
        className={cn('relative top-[-2px] size-2 shrink-0 rounded-full', DOT[answer.tone])}
      />
      {answer.text}
    </p>
  );
}
