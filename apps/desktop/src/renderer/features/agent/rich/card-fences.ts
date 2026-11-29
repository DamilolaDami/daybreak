import { ChatCardInputSchema, type ChatCard } from '@daybreak/contracts';

/** Parse only complete top-level daybreak fences, never examples inside other code fences. */
export function embeddedChatCards(text: string): ChatCard[] {
  const cards: ChatCard[] = [];
  const lines = text.split(/\r?\n/);
  let fence: string | null = null;
  let rich = false;
  let body: string[] = [];
  for (const line of lines) {
    if (!fence) {
      const start = /^ {0,3}(`{3,}|~{3,})([^\s]*)\s*$/.exec(line);
      if (start) {
        fence = start[1] ?? null;
        rich = start[2] === 'daybreak';
        body = [];
      }
    } else {
      const end = /^ {0,3}(`{3,}|~{3,})\s*$/.exec(line)?.[1];
      if (end && end[0] === fence[0] && end.length >= fence.length) {
        if (rich) {
          const card = parseCardFence(body.join('\n'));
          if (card) cards.push(card);
        }
        fence = null;
        rich = false;
        body = [];
      } else if (rich) body.push(line);
    }
    if (cards.length === 20) break;
  }
  return cards;
}
export function parseCardFence(text: string): ChatCard | null {
  if (text.length > 100_000) return null;
  try {
    const input: unknown = JSON.parse(text);
    const parsed = ChatCardInputSchema.safeParse(input);
    return parsed.success ? { ...parsed.data, origin: 'agent', presentedAt: null } : null;
  } catch {
    return null;
  }
}
