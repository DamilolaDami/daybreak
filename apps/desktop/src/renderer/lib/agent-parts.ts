import type { AgentEngine, AgentStreamEvent, ChatPart, ChatCard } from '@daybreak/contracts';

export type MessagePart = ChatPart;

export interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  engine: AgentEngine;
  parts: MessagePart[];
  /** Assistant message still streaming. */
  pending?: boolean;
}

/** Fold one stream event into a message's parts. Pure, so it is easy to test. */
export function applyStreamEvent(parts: MessagePart[], e: AgentStreamEvent): MessagePart[] {
  const out = [...parts];
  const last = out.at(-1);
  if (e.type === 'text') {
    if (last?.kind === 'text') {
      out[out.length - 1] = { kind: 'text', text: last.text + (e.block ? '\n\n' : '') + e.delta };
    } else {
      out.push({ kind: 'text', text: e.delta });
    }
    return out;
  }
  const i = out.findIndex((p) => p.kind === 'tool' && p.id === e.id);
  if (i >= 0) {
    const prev = out[i];
    if (prev?.kind !== 'tool') return out;
    out[i] = {
      ...prev,
      status: e.status,
      name: e.name || prev.name,
      ...(e.input !== undefined ? { input: e.input } : {}),
      ...(e.output !== undefined ? { output: e.output } : {}),
    };
  } else {
    out.push({
      kind: 'tool',
      id: e.id,
      name: e.name,
      status: e.status,
      ...(e.input !== undefined ? { input: e.input } : {}),
      ...(e.output !== undefined ? { output: e.output } : {}),
    });
  }
  return out;
}

/** Card updates replace an existing slot, keeping streamed text and scroll position stable. */
export function upsertPresentation(parts: MessagePart[], card: ChatCard): MessagePart[] {
  const index = parts.findIndex((part) => part.kind === 'presentation' && part.card.id === card.id);
  return index < 0
    ? [...parts, { kind: 'presentation', card }]
    : parts.map((part, i) => (i === index ? { kind: 'presentation', card } : part));
}
