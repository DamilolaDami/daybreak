import { asc, desc, eq } from 'drizzle-orm';
import type { DB } from '../open';
import { chatMessages, chatThreads } from '../schema';

export interface ChatThreadRow {
  id: string;
  engine: 'claude' | 'codex';
  sessionId: string | null;
  title: string;
  createdAt: number;
  updatedAt: number;
}
export interface ChatMessageRow {
  id: string;
  role: 'user' | 'assistant';
  engine: 'claude' | 'codex';
  parts: unknown[];
}

/** Saved agent conversations. A save replaces the thread's messages. */
export function createChatRepo(db: DB) {
  return {
    list(limit = 30): ChatThreadRow[] {
      return db.select().from(chatThreads).orderBy(desc(chatThreads.updatedAt)).limit(limit).all();
    },
    get(threadId: string): { thread: ChatThreadRow; messages: ChatMessageRow[] } | null {
      const thread = db.select().from(chatThreads).where(eq(chatThreads.id, threadId)).get();
      if (!thread) return null;
      const messages = db
        .select()
        .from(chatMessages)
        .where(eq(chatMessages.threadId, threadId))
        .orderBy(asc(chatMessages.ordinal))
        .all()
        .map((m) => ({
          id: m.id,
          role: m.role,
          engine: m.engine,
          parts: (m.partsJson as unknown[]) ?? [],
        }));
      return { thread, messages };
    },
    save(
      thread: Omit<ChatThreadRow, 'createdAt' | 'updatedAt'>,
      messages: ChatMessageRow[],
      now = Date.now(),
    ) {
      db.transaction((tx) => {
        tx.insert(chatThreads)
          .values({ ...thread, createdAt: now, updatedAt: now })
          .onConflictDoUpdate({
            target: chatThreads.id,
            set: {
              engine: thread.engine,
              sessionId: thread.sessionId,
              title: thread.title,
              updatedAt: now,
            },
          })
          .run();
        tx.delete(chatMessages).where(eq(chatMessages.threadId, thread.id)).run();
        messages.forEach((m, i) =>
          tx
            .insert(chatMessages)
            .values({
              id: m.id,
              threadId: thread.id,
              ordinal: i,
              role: m.role,
              engine: m.engine,
              partsJson: m.parts,
              createdAt: now,
            })
            .run(),
        );
      });
    },
    delete(threadId: string) {
      db.delete(chatThreads).where(eq(chatThreads.id, threadId)).run();
    },
  };
}
