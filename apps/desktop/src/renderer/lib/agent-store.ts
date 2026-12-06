import { create } from 'zustand';
import type {
  AgentEngine,
  ChatCard,
  AgentStreamEvent,
  AppProposal,
  MemoryProposal,
  AskUserRequest,
  AskUserResponse,
  CommandRunView,
} from '@daybreak/contracts';
import { AppErrorClient, call } from './ipc';
import {
  applyStreamEvent,
  upsertPresentation,
  type MessagePart,
  type ChatMessage,
} from './agent-parts';
export { applyStreamEvent, type MessagePart, type ChatMessage } from './agent-parts';

interface AgentState {
  open: boolean;
  engine: AgentEngine;
  defaultEngine: AgentEngine;
  /** One resumable CLI session per engine. */
  sessions: Record<AgentEngine, string | null>;
  messages: ChatMessage[];
  pending: boolean;
  /** The saved thread these messages belong to. */
  threadId: string;
  toggle(): void;
  cancel(): Promise<void>;
  onQuestion(request: AskUserRequest): void;
  onAnswer(response: AskUserResponse): void;
  /** Add or update a command card in its turn. */
  onCommand(run: CommandRunView): void;
  /** Restore the latest saved conversation (called once on launch). */
  restore(): Promise<void>;
  /** Open a saved conversation. */
  openThread(threadId: string): Promise<void>;
  setEngine(e: AgentEngine): void;
  reset(): void;
  send(
    text: string,
    context: { view: string; appName: string | null; appId?: string | null; tab?: string },
  ): Promise<void>;
  onPresentation(turnId: string, card: ChatCard): void;
  onStream(turnId: string, e: AgentStreamEvent): void;
  onProposal(p: AppProposal): void;
  onPlanProposal(
    turnId: string,
    plan: { id: string; title: string; appName: string; summary: string },
  ): void;
  setProposalState(proposalId: string, state: 'opened' | 'dismissed'): void;
  onMemoryProposal(p: MemoryProposal): void;
  setMemoryState(proposalId: string, state: 'saved' | 'dismissed'): void;
}

const readOpen = () => {
  try {
    return localStorage.getItem('daybreak.agentOpen') !== '0';
  } catch {
    return true;
  }
};

let seq = 0;
const nextId = () => `m${Date.now().toString(36)}${(seq++).toString(36)}`;

const newThreadId = () => `t${Date.now().toString(36)}${Math.random().toString(36).slice(2, 8)}`;

/** First user line, shortened: the thread's title in Recent chats. */
const titleOf = (messages: ChatMessage[]) => {
  const first = messages.find((m) => m.role === 'user')?.parts[0];
  const t = first?.kind === 'text' ? first.text.replace(/\s+/g, ' ').trim() : '';
  return t.length > 60 ? `${t.slice(0, 57)}…` : t || 'New chat';
};

/** Save the current thread. Failures are logged, never shown mid-chat. */
export function persist() {
  const s = useAgent.getState();
  if (s.messages.length === 0) return;
  void call('chat.save', {
    thread: {
      id: s.threadId,
      engine: s.engine,
      sessionId: s.sessions[s.engine],
      title: titleOf(s.messages),
    },
    messages: s.messages.map(({ id, role, engine, parts }) => ({
      id,
      role,
      engine,
      parts,
    })),
  }).catch((err: unknown) => console.warn('Could not save the chat', err));
}

export const useAgent = create<AgentState>((set, get) => ({
  open: readOpen(),
  engine: 'claude',
  defaultEngine: 'claude',
  sessions: { claude: null, codex: null },
  messages: [],
  pending: false,
  threadId: newThreadId(),
  restore: async () => {
    const preferences = await call('settings.get', {}).catch(() => null);
    if (preferences)
      set((s) => ({
        defaultEngine: preferences.defaultAgent,
        ...(s.messages.length === 0 ? { engine: preferences.defaultAgent } : {}),
      }));
    const [latest] = await call('chat.list', {}).catch(() => []);
    if (latest && get().messages.length === 0) await get().openThread(latest.id);
    const live = await call('agent.questions', {}).catch(() => ({ turnId: null, questions: [] }));
    set((s) => ({
      pending: live.turnId !== null,
      messages: s.messages.map((m) => ({
        ...m,
        pending: m.id === live.turnId,
        parts: m.parts.map((p) =>
          p.kind === 'question' &&
          !p.response &&
          !live.questions.some((q) => q.requestId === p.request.requestId)
            ? {
                ...p,
                response: {
                  requestId: p.request.requestId,
                  turnId: p.request.turnId,
                  answers: [],
                  cancelled: true,
                },
              }
            : p,
        ),
      })),
    }));
    for (const request of live.questions) get().onQuestion(request);
  },
  openThread: async (threadId) => {
    if (get().pending) return;
    const saved = await call('chat.get', { threadId });
    if (!saved) return;
    set((s) => ({
      threadId,
      engine: saved.thread.engine,
      sessions: { ...s.sessions, [saved.thread.engine]: saved.thread.sessionId },
      messages: saved.messages.map((m) => ({ ...m, parts: m.parts })),
    }));
  },
  cancel: async () => {
    const turn = get().messages.findLast((m) => m.pending);
    if (turn) await call('agent.cancel', { turnId: turn.id });
  },
  onQuestion: (request) => {
    set((s) => {
      if (
        s.messages.some((m) =>
          m.parts.some((p) => p.kind === 'question' && p.request.requestId === request.requestId),
        )
      )
        return s;
      const card: MessagePart = { kind: 'question', request };
      const found = s.messages.some((m) => m.id === request.turnId);
      return {
        pending: true,
        open: true,
        messages: found
          ? s.messages.map((m) =>
              m.id === request.turnId ? { ...m, pending: true, parts: [...m.parts, card] } : m,
            )
          : [
              ...s.messages,
              {
                id: request.turnId,
                role: 'assistant',
                engine: s.engine,
                pending: true,
                parts: [card],
              },
            ],
      };
    });
    persist();
  },
  onCommand: (run) => {
    set((s) => {
      const card: MessagePart = { kind: 'command', run };
      const has = (m: ChatMessage) =>
        m.parts.some((p) => p.kind === 'command' && p.run.id === run.id);
      const found = s.messages.some((m) => m.id === run.turnId);
      return {
        messages: found
          ? s.messages.map((m) =>
              m.id !== run.turnId
                ? m
                : {
                    ...m,
                    parts: has(m)
                      ? m.parts.map((p) => (p.kind === 'command' && p.run.id === run.id ? card : p))
                      : [...m.parts, card],
                  },
            )
          : [
              ...s.messages,
              { id: run.turnId, role: 'assistant', engine: s.engine, pending: true, parts: [card] },
            ],
      };
    });
  },
  onAnswer: (response) => {
    set((s) => ({
      messages: s.messages.map((m) => ({
        ...m,
        parts: m.parts.map((p) =>
          p.kind === 'question' && p.request.requestId === response.requestId
            ? { ...p, response }
            : p,
        ),
      })),
    }));
    persist();
  },
  toggle: () => {
    const open = !get().open;
    try {
      localStorage.setItem('daybreak.agentOpen', open ? '1' : '0');
    } catch {
      // Per-viewer convenience only.
    }
    set({ open });
  },
  // Switching engine starts a fresh thread: each CLI has its own memory.
  setEngine: (engine) => {
    if (get().pending) return;
    set((s) => ({
      engine,
      messages: [],
      threadId: newThreadId(),
      sessions: { ...s.sessions, [engine]: null },
    }));
  },
  reset: () => {
    if (get().pending) return;
    set((s) => ({
      engine: s.defaultEngine,
      messages: [],
      threadId: newThreadId(),
      sessions: { ...s.sessions, [s.defaultEngine]: null },
    }));
  },

  send: async (text, context) => {
    const { engine, sessions, pending } = get();
    if (pending) return;
    const turnId = nextId();
    set((s) => ({
      pending: true,
      messages: [
        ...s.messages,
        { id: nextId(), role: 'user', engine, parts: [{ kind: 'text', text }] },
        { id: turnId, role: 'assistant', engine, parts: [], pending: true },
      ],
    }));
    const finish = (fn: (m: ChatMessage) => ChatMessage) => {
      set((s) => ({
        pending: false,
        messages: s.messages.map((m) => (m.id === turnId ? fn({ ...m, pending: false }) : m)),
      }));
      persist();
    };
    try {
      const reply = await call('agent.send', {
        engine,
        turnId,
        message: text,
        sessionId: sessions[engine],
        context,
      });
      set((s) => ({ sessions: { ...s.sessions, [engine]: reply.sessionId } }));
      // If nothing streamed (older CLI), show the final text.
      finish((m) =>
        m.parts.some((p) => p.kind === 'text')
          ? m
          : { ...m, parts: [...m.parts, { kind: 'text', text: reply.text }] },
      );
    } catch (err) {
      const msg =
        err instanceof AppErrorClient
          ? err.error.message
          : 'The agent could not answer. Try again.';
      finish((m) => ({
        ...m,
        parts: [
          // A tool still "running" when the turn failed did not finish.
          ...m.parts
            .filter((p) => p.kind !== 'error')
            .map((p) =>
              p.kind === 'tool' && p.status === 'running' ? { ...p, status: 'error' as const } : p,
            ),
          { kind: 'error', text: msg },
        ],
      }));
    }
  },

  onStream: (turnId, e) =>
    set((s) => ({
      messages: s.messages.map((m) =>
        m.id === turnId ? { ...m, parts: applyStreamEvent(m.parts, e) } : m,
      ),
    })),

  // Proposals arrive from the tool server while a turn runs: attach to it.
  onProposal: (proposal) =>
    set((s) => {
      const idx = s.messages.findLastIndex((m) => m.role === 'assistant');
      const card: MessagePart = { kind: 'proposal', proposal, state: 'open' };
      if (idx < 0)
        return {
          messages: [
            ...s.messages,
            { id: nextId(), role: 'assistant', engine: s.engine, parts: [card] },
          ],
        };
      return {
        messages: s.messages.map((m, i) => (i === idx ? { ...m, parts: [...m.parts, card] } : m)),
      };
    }),

  onPresentation: (turnId, card) =>
    set((state) => ({
      messages: state.messages.map((message) =>
        message.id === turnId && message.role === 'assistant' && message.pending
          ? { ...message, parts: upsertPresentation(message.parts, card) }
          : message,
      ),
    })),
  onPlanProposal: (turnId, plan) =>
    set((s) => {
      const idx = s.messages.findIndex((m) => m.id === turnId);
      const card: MessagePart = { kind: 'plan', plan };
      if (idx < 0)
        return {
          messages: [
            ...s.messages,
            { id: nextId(), role: 'assistant', engine: s.engine, parts: [card] },
          ],
        };
      return {
        messages: s.messages.map((m, i) => (i === idx ? { ...m, parts: [...m.parts, card] } : m)),
      };
    }),

  // Like app proposals: attach the card to the turn that suggested it.
  onMemoryProposal: (proposal) =>
    set((s) => {
      const idx = s.messages.findLastIndex((m) => m.role === 'assistant');
      const card: MessagePart = { kind: 'memory', proposal, state: 'open' };
      if (idx < 0)
        return {
          messages: [
            ...s.messages,
            { id: nextId(), role: 'assistant', engine: s.engine, parts: [card] },
          ],
        };
      return {
        messages: s.messages.map((m, i) => (i === idx ? { ...m, parts: [...m.parts, card] } : m)),
      };
    }),

  setMemoryState: (proposalId, state) => {
    set((s) => ({
      messages: s.messages.map((m) => ({
        ...m,
        parts: m.parts.map((p) =>
          p.kind === 'memory' && p.proposal.id === proposalId ? { ...p, state } : p,
        ),
      })),
    }));
    persist();
  },

  setProposalState: (proposalId, state) => {
    set((s) => ({
      messages: s.messages.map((m) => ({
        ...m,
        parts: m.parts.map((p) =>
          p.kind === 'proposal' && p.proposal.id === proposalId ? { ...p, state } : p,
        ),
      })),
    }));
    persist();
  },
}));

export { subscribeAgentEvents, askAgent } from './agent-events';
